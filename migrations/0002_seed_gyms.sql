-- Seed gyms, grades and the demo user. Gym ids equal slugs; grade ids are '<gym>-<key>'.
-- Gyms are inserted in name order. V-ranges stay NULL for BHive and Boulderworld (not yet provided).

INSERT INTO gyms (id, slug, name, scale_kind) VALUES
  ('bhive', 'bhive', 'BHive', 'color'),
  ('boulderworld', 'boulderworld', 'Boulderworld', 'slices'),
  ('goodclimbs', 'goodclimbs', 'Goodclimbs', 'v'),
  ('zboulderspace', 'zboulderspace', 'ZBoulderspace', 'v');

-- BHive: colour tags easiest to hardest; orange is the wildcard (sort_order NULL).
INSERT INTO grades (id, gym_id, label, sort_order, color_key, v_min, v_max) VALUES
  ('bhive-green', 'bhive', 'Green', 1, 'green', NULL, NULL),
  ('bhive-yellow', 'bhive', 'Yellow', 2, 'yellow', NULL, NULL),
  ('bhive-red', 'bhive', 'Red', 3, 'red', NULL, NULL),
  ('bhive-black', 'bhive', 'Black', 4, 'black', NULL, NULL),
  ('bhive-blue', 'bhive', 'Blue', 5, 'blue', NULL, NULL),
  ('bhive-pink', 'bhive', 'Pink', 6, 'pink', NULL, NULL),
  ('bhive-teal', 'bhive', 'Teal', 7, 'teal', NULL, NULL),
  ('bhive-orange', 'bhive', 'Wildcard', NULL, 'orange', NULL, NULL);

-- Boulderworld: slices 1-8.
INSERT INTO grades (id, gym_id, label, sort_order, color_key, v_min, v_max) VALUES
  ('boulderworld-1', 'boulderworld', '1', 1, NULL, NULL, NULL),
  ('boulderworld-2', 'boulderworld', '2', 2, NULL, NULL, NULL),
  ('boulderworld-3', 'boulderworld', '3', 3, NULL, NULL, NULL),
  ('boulderworld-4', 'boulderworld', '4', 4, NULL, NULL, NULL),
  ('boulderworld-5', 'boulderworld', '5', 5, NULL, NULL, NULL),
  ('boulderworld-6', 'boulderworld', '6', 6, NULL, NULL, NULL),
  ('boulderworld-7', 'boulderworld', '7', 7, NULL, NULL, NULL),
  ('boulderworld-8', 'boulderworld', '8', 8, NULL, NULL, NULL);

-- goodclimbs: V0-V10.
INSERT INTO grades (id, gym_id, label, sort_order, color_key, v_min, v_max) VALUES
  ('goodclimbs-v0', 'goodclimbs', 'V0', 0, NULL, 0, 0),
  ('goodclimbs-v1', 'goodclimbs', 'V1', 1, NULL, 1, 1),
  ('goodclimbs-v2', 'goodclimbs', 'V2', 2, NULL, 2, 2),
  ('goodclimbs-v3', 'goodclimbs', 'V3', 3, NULL, 3, 3),
  ('goodclimbs-v4', 'goodclimbs', 'V4', 4, NULL, 4, 4),
  ('goodclimbs-v5', 'goodclimbs', 'V5', 5, NULL, 5, 5),
  ('goodclimbs-v6', 'goodclimbs', 'V6', 6, NULL, 6, 6),
  ('goodclimbs-v7', 'goodclimbs', 'V7', 7, NULL, 7, 7),
  ('goodclimbs-v8', 'goodclimbs', 'V8', 8, NULL, 8, 8),
  ('goodclimbs-v9', 'goodclimbs', 'V9', 9, NULL, 9, 9),
  ('goodclimbs-v10', 'goodclimbs', 'V10', 10, NULL, 10, 10);

-- zboulderspace: V0-V10.
INSERT INTO grades (id, gym_id, label, sort_order, color_key, v_min, v_max) VALUES
  ('zboulderspace-v0', 'zboulderspace', 'V0', 0, NULL, 0, 0),
  ('zboulderspace-v1', 'zboulderspace', 'V1', 1, NULL, 1, 1),
  ('zboulderspace-v2', 'zboulderspace', 'V2', 2, NULL, 2, 2),
  ('zboulderspace-v3', 'zboulderspace', 'V3', 3, NULL, 3, 3),
  ('zboulderspace-v4', 'zboulderspace', 'V4', 4, NULL, 4, 4),
  ('zboulderspace-v5', 'zboulderspace', 'V5', 5, NULL, 5, 5),
  ('zboulderspace-v6', 'zboulderspace', 'V6', 6, NULL, 6, 6),
  ('zboulderspace-v7', 'zboulderspace', 'V7', 7, NULL, 7, 7),
  ('zboulderspace-v8', 'zboulderspace', 'V8', 8, NULL, 8, 8),
  ('zboulderspace-v9', 'zboulderspace', 'V9', 9, NULL, 9, 9),
  ('zboulderspace-v10', 'zboulderspace', 'V10', 10, NULL, 10, 10);

INSERT INTO users (id, google_sub, email, name, is_demo, created_at)
VALUES ('demo', 'demo', 'demo@sendit.invalid', 'Demo', 1, 0);
