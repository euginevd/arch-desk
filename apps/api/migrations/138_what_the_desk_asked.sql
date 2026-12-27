-- 138: which question the desk asked in each reply, so the page can offer its answers to pick from.
-- goes-back: yes
ALTER TABLE request_turns ADD COLUMN asks text;
