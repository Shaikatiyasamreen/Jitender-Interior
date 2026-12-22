CREATE DATABASE IF NOT EXISTS jitender_interior;
USE jitender_interior;

CREATE TABLE IF NOT EXISTS inquiries (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    name VARCHAR(100) NOT NULL,
    phone VARCHAR(20) NOT NULL,
    email VARCHAR(254) NULL,
    service ENUM('canteen-setup', 'modular-kitchen', 'smart-interiors', 'carpentry', 'painting', 'tiles', 'electrical', 'other') NOT NULL,
    location VARCHAR(120) NULL,
    message TEXT NOT NULL,
    status ENUM('Pending', 'Contacted', 'Completed') NOT NULL DEFAULT 'Pending',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    INDEX idx_inquiries_created_at (created_at),
    INDEX idx_inquiries_status (status)
);

ALTER TABLE inquiries
    MODIFY service ENUM('canteen-setup', 'modular-kitchen', 'smart-interiors', 'carpentry', 'painting', 'tiles', 'electrical', 'other') NOT NULL;

INSERT INTO inquiries (name, phone, email, service, location, message, status)
VALUES
    ('Sample Customer One', '+91 90000 00001', 'sample.one@example.com', 'carpentry', 'Bengaluru', 'Looking for a custom wardrobe and a small door repair.', 'Pending'),
    ('Sample Customer Two', '+91 90000 00002', 'sample.two@example.com', 'painting', 'Bengaluru', 'Would like to repaint two rooms and discuss color options.', 'Contacted'),
    ('Sample Customer Three', '+91 90000 00003', NULL, 'tiles', 'Bengaluru', 'Interested in replacing the kitchen floor tiles.', 'Completed');
