-- Passwordless identities use NULL. Existing hashes are unchanged.
ALTER TABLE "users" ALTER COLUMN "password" DROP NOT NULL;
