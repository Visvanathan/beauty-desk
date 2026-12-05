-- Saree draping photo for the demo course and service (file in public/images/demo/courses/).
-- Same rule as 20261208090000_demo_photos: only empty fields on the demo records are filled.

UPDATE "courses" SET "image" = '/images/demo/courses/saree-draping.jpg'
WHERE "code" = 'SDM' AND "image" IS NULL;

UPDATE "parlour_services" SET "image" = '/images/demo/courses/saree-draping.jpg'
WHERE "name" = 'Saree draping' AND "image" IS NULL;
