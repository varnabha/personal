-- ============================================================
-- Storeify Watches - MySQL Database Schema
-- Database : u735789004_perfume
-- User     : u735789004_perfume
-- Password : Zara@999
-- Run this in phpMyAdmin → SQL tab
-- ============================================================

CREATE TABLE IF NOT EXISTS `products` (
  `id`                  INT           NOT NULL AUTO_INCREMENT,
  `product_name`        VARCHAR(255)  NOT NULL,
  `category`            VARCHAR(100)  DEFAULT 'uncategorized',
  `main_price`          DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `discount_price`      DECIMAL(10,2) DEFAULT NULL,
  `stock_quantity`      INT           NOT NULL DEFAULT 0,
  `short_description`   TEXT,
  `product_image_url`   TEXT,
  `product_image_urls`  LONGTEXT      COMMENT 'JSON array of image URLs',
  `colour_options`      TEXT          COMMENT 'JSON array of hex colour strings',
  `product_tags`        TEXT          COMMENT 'JSON array of tag strings',
  `featured`            TINYINT(1)    NOT NULL DEFAULT 0,
  `badge`               VARCHAR(100)  DEFAULT '',
  `product_colour`      VARCHAR(50)   DEFAULT '',
  `box`                 VARCHAR(50)   DEFAULT 'without box',
  `box_price`           DECIMAL(10,2) DEFAULT 0.00,
  `created_at`          TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`          TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  INDEX `idx_category`  (`category`),
  INDEX `idx_featured`  (`featured`),
  INDEX `idx_created`   (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- ============================================================
-- Sample product (remove or keep for testing)
-- ============================================================
INSERT INTO `products`
  (product_name, category, main_price, discount_price, stock_quantity,
   short_description, product_image_url, product_image_urls,
   colour_options, product_tags, featured, badge, box, box_price)
VALUES
  ('Premium Rolex Style Watch', 'mens-watches', 4999.00, 3499.00, 25,
   'Elegant premium quality watch with stainless steel strap and scratch-resistant glass.',
   '/uploads/sample.jpg',
   '["/uploads/sample.jpg"]',
   '["#c0c0c0","#d4af37","#000000"]',
   '["watches","premium","mens"]',
   1, 'Hot', 'with box', 299.00);
