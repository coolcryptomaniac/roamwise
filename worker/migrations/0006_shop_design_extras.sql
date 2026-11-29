-- Which extra product files a shop-engine design has besides print.png: 'mug,poster' when mug.png and
-- poster.png (and their mockups) exist in R2 next to it. Filled by design.py for new designs and by the
-- extras backfill workflow for older ones. Empty = apparel/tote only.
ALTER TABLE shop_designs ADD COLUMN extras TEXT NOT NULL DEFAULT '';
