ALTER TABLE revenues ADD COLUMN payment_method_id TEXT REFERENCES payment_methods(id);

UPDATE revenues SET payment_method_id = 'pm-bank' WHERE payment_method_id IS NULL;
