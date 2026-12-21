CREATE TABLE resend_daily_budget (
  day date PRIMARY KEY,
  attempts integer NOT NULL CHECK (attempts BETWEEN 1 AND 100)
);
