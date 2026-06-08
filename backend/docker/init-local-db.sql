DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'myuser') THEN
    CREATE ROLE myuser LOGIN PASSWORD '0000';
  END IF;
END $$;

SELECT 'CREATE DATABASE db_sport OWNER myuser'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'db_sport') \gexec

GRANT ALL PRIVILEGES ON DATABASE db_sport TO myuser;
