CREATE TABLE `request_action` (
	`id` text PRIMARY KEY NOT NULL,
	`request_id` integer NOT NULL,
	`action` text NOT NULL,
	`actor_id` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`request_id`) REFERENCES `photo_request`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `request_notification` (
	`id` text PRIMARY KEY NOT NULL,
	`request_id` integer,
	`audience` text NOT NULL,
	`recipient` text,
	`text` text NOT NULL,
	`callback_data` text,
	`kind` text,
	`photographer_id` text,
	`reminder_generation` integer,
	`created_at` integer NOT NULL,
	`state` text DEFAULT 'pending' NOT NULL,
	`sent_at` integer,
	`error` text,
	FOREIGN KEY (`request_id`) REFERENCES `photo_request`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `request_notification_pending_idx` ON `request_notification` (`state`,`created_at`);--> statement-breakpoint
CREATE TABLE `role` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`permissions` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `role_name_unique` ON `role` (`name`);--> statement-breakpoint
CREATE TABLE `user_role` (
	`user_id` text NOT NULL,
	`role_id` text NOT NULL,
	PRIMARY KEY(`user_id`, `role_id`),
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`role_id`) REFERENCES `role`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `user_role_role_id_idx` ON `user_role` (`role_id`);--> statement-breakpoint
ALTER TABLE `album` ADD `request_id` integer REFERENCES photo_request(id) ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE `album` ADD `review_status` text DEFAULT 'approved' NOT NULL;--> statement-breakpoint
ALTER TABLE `album` ADD `review_feedback` text;--> statement-breakpoint
ALTER TABLE `album` ADD `reviewed_at` integer;--> statement-breakpoint
ALTER TABLE `album` ADD `reviewed_by` text REFERENCES user(id) ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE `album` ADD `published_at` integer;--> statement-breakpoint
ALTER TABLE `album` ADD `listed` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `album` ADD `counts_toward_semester_total` integer DEFAULT true NOT NULL;--> statement-breakpoint
CREATE INDEX `album_request_id_idx` ON `album` (`request_id`);--> statement-breakpoint
CREATE INDEX `album_review_status_idx` ON `album` (`review_status`,`event_date`);--> statement-breakpoint
ALTER TABLE `album_member` ADD `co_author_approved` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `photo_request` ADD `workflow_version` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `photo_request` ADD `customer_submission_key` text;--> statement-breakpoint
ALTER TABLE `photo_request` ADD `last_actor_id` text;--> statement-breakpoint
ALTER TABLE `photo_request` ADD `completed_at` integer;--> statement-breakpoint
ALTER TABLE `photo_request` ADD `completed_by` text REFERENCES user(id) ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE `photo_request` ADD `rejected_at` integer;--> statement-breakpoint
ALTER TABLE `photo_request` ADD `rejected_by` text REFERENCES user(id) ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE `photo_request` ADD `rejection_reason` text;--> statement-breakpoint
CREATE UNIQUE INDEX `photo_request_submission_key_idx` ON `photo_request` (`customer_submission_key`);--> statement-breakpoint
ALTER TABLE `request_assignment` ADD `workflow_version` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `request_assignment` ADD `last_action_by` text;--> statement-breakpoint
ALTER TABLE `request_assignment` ADD `last_swap_outcome` text;--> statement-breakpoint
ALTER TABLE `request_assignment` ADD `reminder_generation` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `settings` ADD `minimum_albums_per_semester` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
CREATE TRIGGER photo_request_closure_guard
BEFORE UPDATE OF completed_at, rejected_at, cancelled_at ON photo_request
WHEN (NEW.completed_at IS NOT NULL) + (NEW.rejected_at IS NOT NULL) + (NEW.cancelled_at IS NOT NULL) > 1
  OR (OLD.cancelled_at IS NOT NULL AND NEW.cancelled_at IS NOT OLD.cancelled_at)
BEGIN
  SELECT RAISE(ABORT, 'Request already closed');
END;
--> statement-breakpoint
CREATE TRIGGER request_assignment_closed_insert_guard
BEFORE INSERT ON request_assignment
WHEN NEW.status = 'assigned' AND EXISTS (
  SELECT 1 FROM photo_request r WHERE r.id=NEW.request_id AND
  (r.completed_at IS NOT NULL OR r.rejected_at IS NOT NULL OR r.cancelled_at IS NOT NULL)
)
BEGIN
  SELECT RAISE(ABORT, 'Request already closed');
END;
--> statement-breakpoint
CREATE TRIGGER request_assignment_closed_change_guard
BEFORE UPDATE OF status, replacement_to_user_id ON request_assignment
WHEN (NEW.status = 'assigned' AND OLD.status <> 'assigned' OR NEW.replacement_to_user_id IS NOT NULL AND NEW.replacement_to_user_id IS NOT OLD.replacement_to_user_id OR NEW.status = 'replaced' AND OLD.status <> 'replaced')
  AND EXISTS (SELECT 1 FROM photo_request r WHERE r.id=NEW.request_id AND
  (r.completed_at IS NOT NULL OR r.rejected_at IS NOT NULL OR r.cancelled_at IS NOT NULL))
BEGIN
  SELECT RAISE(ABORT, 'Request already closed');
END;
--> statement-breakpoint
CREATE TRIGGER photo_request_close_slots
AFTER UPDATE OF completed_at, rejected_at, cancelled_at ON photo_request
WHEN NEW.workflow_version > OLD.workflow_version AND (NEW.completed_at IS NOT NULL OR NEW.rejected_at IS NOT NULL OR NEW.cancelled_at IS NOT NULL)
BEGIN
  UPDATE request_assignment SET replacement_to_user_id = NULL, replacement_requested_at = NULL,
    last_swap_outcome = NULL
  WHERE request_id = NEW.id AND replacement_to_user_id IS NOT NULL;
  UPDATE request_assignment SET status='cancelled'
  WHERE request_id = NEW.id AND status='assigned' AND (NEW.rejected_at IS NOT NULL OR NEW.cancelled_at IS NOT NULL);
END;
--> statement-breakpoint
CREATE TRIGGER request_assignment_accept_guard
BEFORE UPDATE OF status ON request_assignment
WHEN OLD.status = 'assigned' AND NEW.status = 'replaced' AND NEW.workflow_version > OLD.workflow_version AND NEW.last_swap_outcome='accepted' AND OLD.replacement_to_user_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM photo_request r
    JOIN user sender ON sender.id = OLD.photographer_user_id
    JOIN user target ON target.id = OLD.replacement_to_user_id
    WHERE r.id=OLD.request_id AND r.completed_at IS NULL AND r.rejected_at IS NULL AND r.cancelled_at IS NULL
      AND sender.is_member=1 AND sender.status='Active' AND sender.banned_at IS NULL
      AND target.is_member=1 AND target.status='Active' AND target.banned_at IS NULL
      AND sender.telegram_chat_id IS NOT NULL AND sender.telegram_chat_id <> ''
      AND target.telegram_chat_id IS NOT NULL AND target.telegram_chat_id <> ''
      AND (SELECT count(*) FROM user u WHERE u.telegram_chat_id=sender.telegram_chat_id)=1
      AND (SELECT count(*) FROM user u WHERE u.telegram_chat_id=target.telegram_chat_id)=1
      AND NOT EXISTS (SELECT 1 FROM request_assignment a WHERE a.request_id=r.id AND a.status='assigned' AND a.photographer_user_id=target.id)
  )
BEGIN
  SELECT RAISE(ABORT, 'Swap no longer available');
END;
--> statement-breakpoint
CREATE TRIGGER request_assignment_apply_swap
AFTER UPDATE OF status ON request_assignment
WHEN OLD.status = 'assigned' AND NEW.status = 'replaced' AND NEW.workflow_version > OLD.workflow_version AND NEW.last_swap_outcome='accepted' AND OLD.replacement_to_user_id IS NOT NULL
BEGIN
  INSERT INTO request_assignment (request_id, photographer_user_id, status, deadline, assigned_at, workflow_version, reminder_generation)
  VALUES (OLD.request_id, OLD.replacement_to_user_id, 'assigned', OLD.deadline,
    cast(unixepoch('subsecond') * 1000 as integer), 2, OLD.reminder_generation + 1);
  UPDATE request_assignment SET replacement_to_user_id=NULL, replacement_requested_at=NULL, last_swap_outcome=NULL
  WHERE request_id=OLD.request_id AND status='assigned' AND replacement_to_user_id=OLD.replacement_to_user_id;
  INSERT INTO request_action VALUES (lower(hex(randomblob(16))), OLD.request_id, 'swap',
    coalesce(NEW.last_action_by, OLD.replacement_to_user_id), cast(unixepoch('subsecond') * 1000 as integer));
  INSERT INTO request_notification(id,request_id,audience,recipient,text,created_at)
  SELECT 'swap-accept:'||OLD.id||':'||u.id, OLD.request_id, 'member', u.telegram_chat_id,
    'Photographer swap accepted for '||r.event_name||'.', cast(unixepoch('subsecond') * 1000 as integer)
  FROM user u, photo_request r WHERE r.id=OLD.request_id AND u.id IN (OLD.photographer_user_id,OLD.replacement_to_user_id) AND u.telegram_chat_id IS NOT NULL;
END;
--> statement-breakpoint
CREATE TRIGGER request_assignment_swap_offer_audit
AFTER UPDATE OF replacement_to_user_id ON request_assignment
WHEN NEW.workflow_version > OLD.workflow_version AND NEW.last_swap_outcome='offered'
  AND NEW.replacement_to_user_id IS NOT NULL AND NEW.replacement_to_user_id IS NOT OLD.replacement_to_user_id
BEGIN
  INSERT INTO request_action VALUES (lower(hex(randomblob(16))),NEW.request_id,'swap_offer',
    coalesce(NEW.last_action_by, NEW.photographer_user_id), coalesce(NEW.replacement_requested_at,cast(unixepoch('subsecond') * 1000 as integer)));
  INSERT OR IGNORE INTO request_notification(id,request_id,audience,recipient,text,callback_data,created_at)
  SELECT 'swap-offer:'||NEW.id||':'||NEW.replacement_requested_at,NEW.request_id,'member',u.telegram_chat_id,
    'Swap offer for '||r.event_name||'. Open My Requests to respond.',
    NULL,coalesce(NEW.replacement_requested_at,cast(unixepoch('subsecond') * 1000 as integer))
  FROM user u, photo_request r WHERE u.id=NEW.replacement_to_user_id AND r.id=NEW.request_id AND u.telegram_chat_id IS NOT NULL;
END;
--> statement-breakpoint
CREATE TRIGGER request_assignment_swap_resolve_audit
AFTER UPDATE OF replacement_to_user_id ON request_assignment
WHEN NEW.workflow_version > OLD.workflow_version AND NEW.last_swap_outcome IN ('cancelled','declined')
  AND OLD.replacement_to_user_id IS NOT NULL AND NEW.replacement_to_user_id IS NULL
BEGIN
  INSERT INTO request_action VALUES (lower(hex(randomblob(16))),NEW.request_id,'swap_'||NEW.last_swap_outcome,
    coalesce(NEW.last_action_by,NEW.photographer_user_id),cast(unixepoch('subsecond') * 1000 as integer));
  INSERT OR IGNORE INTO request_notification(id,request_id,audience,recipient,text,created_at)
  SELECT 'swap-resolved:'||NEW.id||':'||OLD.replacement_requested_at||':'||u.id,NEW.request_id,'member',u.telegram_chat_id,
    'Swap '||NEW.last_swap_outcome||' for '||r.event_name||'.',cast(unixepoch('subsecond') * 1000 as integer)
  FROM user u, photo_request r WHERE r.id=NEW.request_id AND u.id IN (OLD.photographer_user_id,OLD.replacement_to_user_id) AND u.telegram_chat_id IS NOT NULL;
END;
--> statement-breakpoint
CREATE TRIGGER photo_request_created_audit
AFTER INSERT ON photo_request
WHEN NEW.workflow_version=1
BEGIN
  INSERT INTO request_action VALUES (lower(hex(randomblob(16))),NEW.id,'create',
    coalesce(NEW.last_actor_id,NEW.customer_telegram_chat_id),NEW.created_at);
END;
--> statement-breakpoint
CREATE TRIGGER request_assignment_taken_audit
AFTER INSERT ON request_assignment
WHEN NEW.workflow_version=1 AND NEW.status='assigned'
BEGIN
  INSERT INTO request_action VALUES (lower(hex(randomblob(16))),NEW.request_id,'take',NEW.photographer_user_id,NEW.assigned_at);
  INSERT OR IGNORE INTO request_notification(id,request_id,audience,recipient,text,created_at)
  SELECT 'take-member:'||NEW.id,NEW.request_id,'member',u.telegram_chat_id,
    'You took '||r.event_name||'. Open My Requests for details.',NEW.assigned_at
  FROM photo_request r, user u WHERE r.id=NEW.request_id AND u.id=NEW.photographer_user_id AND u.telegram_chat_id IS NOT NULL;
END;
--> statement-breakpoint
CREATE TRIGGER photo_request_closed_audit
AFTER UPDATE OF completed_at,rejected_at,cancelled_at ON photo_request
WHEN NEW.workflow_version > OLD.workflow_version AND
  (NEW.completed_at IS NOT OLD.completed_at OR NEW.rejected_at IS NOT OLD.rejected_at OR NEW.cancelled_at IS NOT OLD.cancelled_at)
BEGIN
  INSERT INTO request_action VALUES (lower(hex(randomblob(16))),NEW.id,
    CASE WHEN NEW.completed_at IS NOT NULL THEN 'complete' WHEN NEW.rejected_at IS NOT NULL THEN 'reject'
      WHEN NEW.cancelled_at IS NOT NULL THEN 'cancel' ELSE 'reopen' END,
    coalesce(NEW.completed_by,NEW.rejected_by,NEW.cancelled_by,NEW.last_actor_id,'unknown'),
    coalesce(NEW.completed_at,NEW.rejected_at,NEW.cancelled_at,NEW.updated_at));
END;
--> statement-breakpoint
CREATE TRIGGER request_action_notifications
AFTER INSERT ON request_action
BEGIN
  INSERT OR IGNORE INTO request_notification(id,request_id,audience,text,created_at)
  SELECT 'audit:'||NEW.id,r.id,'audit','Request: '||r.event_name||char(10)||'Action: '||NEW.action||char(10)||'Actor: '||NEW.actor_id,NEW.created_at
  FROM photo_request r WHERE r.id=NEW.request_id;
  INSERT OR IGNORE INTO request_notification(id,request_id,audience,text,kind,created_at)
  SELECT 'application:'||NEW.id,r.id,'applications','Update request card','application-card',NEW.created_at
  FROM photo_request r WHERE r.id=NEW.request_id AND NEW.action IN ('create','take','complete','reject','reopen','cancel','swap');
  INSERT OR IGNORE INTO request_notification(id,request_id,audience,recipient,text,created_at)
  SELECT 'customer:'||NEW.id,r.id,'customer',r.customer_telegram_chat_id,
    CASE NEW.action WHEN 'take' THEN 'Your photography request "'||r.event_name||'" is Taken. All photographer slots are filled.'
      WHEN 'complete' THEN 'Your photography request "'||r.event_name||'" is Completed.' ||
        coalesce((SELECT char(10)||'Approved albums:'||char(10)||group_concat('{{APP_URL}}/albums/'||a.id,char(10))
          FROM album a WHERE a.request_id=r.id AND a.review_status='approved' AND a.deleted_at IS NULL HAVING count(*)>0),'')
      WHEN 'reject' THEN 'Your photography request "'||r.event_name||'" was Rejected. Reason: '||coalesce(r.rejection_reason,'')
      WHEN 'reopen' THEN 'Your photography request "'||r.event_name||'" was reopened.' END,
    NEW.created_at FROM photo_request r WHERE r.id=NEW.request_id AND (
      NEW.action IN ('complete','reject','reopen') OR NEW.action='take' AND
      (SELECT count(*) FROM request_assignment a WHERE a.request_id=r.id AND a.status='assigned')=r.photographers_needed
    );
END;
