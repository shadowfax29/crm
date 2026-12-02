CREATE TABLE IF NOT EXISTS sign_requests (
  id            BIGINT AUTO_INCREMENT PRIMARY KEY,
  deal_id       VARCHAR(64)  NOT NULL,
  io_id         VARCHAR(64)  NULL,
  zoho_request_id VARCHAR(64) NULL,
  request_name  VARCHAR(255) NULL,
  status        ENUM('sending','draft','inprogress','completed','declined','recalled','expired','error')
                NOT NULL DEFAULT 'sending',
  sent_by_name  VARCHAR(120) NULL,
  sent_at       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at  DATETIME     NULL,
  last_error    TEXT         NULL,
  actions_json  TEXT         NULL,
  signed_pdf_path VARCHAR(512) NULL,
  INDEX idx_sign_deal (deal_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Run once: ALTER TABLE sign_requests ADD COLUMN signed_pdf_path VARCHAR(512) NULL;
