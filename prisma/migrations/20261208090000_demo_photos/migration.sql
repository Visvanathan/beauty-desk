-- Demo photos for the sample courses, services, plans, bundle, trainers and stylists.
-- The files ship in public/images/demo/. Only empty fields on the demo records (matched by
-- course code or exact name) are filled, so anything uploaded in the admin panel is never replaced
-- and a real academy's own records are left alone. Replace any of them from the admin panel.

-- Courses (Admin → Courses)
UPDATE "courses" AS c SET "image" = v.image
FROM (VALUES
  ('BMK',  '/images/demo/courses/bridal-makeup.jpg'),
  ('HDA',  '/images/demo/courses/hd-airbrush-makeup.jpg'),
  ('SMW',  '/images/demo/courses/self-makeup.jpg'),
  ('HSE',  '/images/demo/courses/hair-styling.jpg'),
  ('NAE',  '/images/demo/courses/nail-art.jpg'),
  ('SCF',  '/images/demo/courses/skin-care.jpg'),
  ('MBO',  '/images/demo/courses/makeup-basics.jpg'),
  ('FREE', '/images/demo/courses/everyday-makeup.jpg')
) AS v(code, image)
WHERE c."code" = v.code AND c."image" IS NULL;

-- Services (Admin → Appointments)
UPDATE "parlour_services" AS s SET "image" = v.image
FROM (VALUES
  ('Haircut & blow-dry',  '/images/demo/services/haircut.jpg'),
  ('Hair spa',            '/images/demo/services/hair-spa.jpg'),
  ('Global hair colour',  '/images/demo/services/hair-colour.jpg'),
  ('Classic facial',      '/images/demo/services/facial.jpg'),
  ('Cleanup',             '/images/demo/services/cleanup.jpg'),
  ('Eyebrow threading',   '/images/demo/services/eyebrow.jpg'),
  ('Full-arm waxing',     '/images/demo/services/waxing.jpg'),
  ('Manicure',            '/images/demo/services/manicure.jpg'),
  ('Gel nail extensions', '/images/demo/services/gel-nails.jpg'),
  ('Party makeup',        '/images/demo/services/party-makeup.jpg')
) AS v(name, image)
WHERE s."name" = v.name AND s."image" IS NULL;

-- Packages and memberships (Admin → Appointments)
UPDATE "parlour_plans" AS p SET "image" = v.image
FROM (VALUES
  ('6 facials',       '/images/demo/services/facial.jpg'),
  ('5 hair spas',     '/images/demo/services/hair-spa.jpg'),
  ('Gold membership', '/images/demo/services/salon.jpg')
) AS v(name, image)
WHERE p."name" = v.name AND p."image" IS NULL;

-- Online course bundle (Admin → Learning → Bundles)
UPDATE "bundles" SET "image" = '/images/demo/courses/self-makeup.jpg'
WHERE "name" = 'Makeup and Skin Starter Pack' AND "image" IS NULL;

-- Trainers and stylists shown on the website (Admin → Team / Trainers)
UPDATE "staff" AS st SET "photo" = v.photo
FROM (VALUES
  ('Priya Trainer',        '/images/demo/staff/priya.jpg'),
  ('Lakshmi Hair Trainer', '/images/demo/staff/lakshmi.jpg'),
  ('Fathima Nail Trainer', '/images/demo/staff/fathima.jpg'),
  ('Nisha Reception',      '/images/demo/staff/nisha.jpg'),
  ('Sana Stylist',         '/images/demo/staff/sana.jpg')
) AS v(name, photo)
WHERE st."name" = v.name AND st."photo" IS NULL;
