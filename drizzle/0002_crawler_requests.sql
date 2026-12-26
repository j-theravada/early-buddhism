CREATE TABLE `crawler_requests` (
	`day` text NOT NULL,
	`crawler` text NOT NULL,
	`requests` integer NOT NULL,
	PRIMARY KEY(`day`, `crawler`)
);
