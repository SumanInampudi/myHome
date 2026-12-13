UPDATE expenses SET tax_tag = 'bank' WHERE tax_tag = 'gst';
UPDATE expenses SET tax_tag = 'upi' WHERE tax_tag = 'non_gst';
UPDATE expenses SET vendor = NULL WHERE vendor IS NOT NULL AND vendor <> '';
