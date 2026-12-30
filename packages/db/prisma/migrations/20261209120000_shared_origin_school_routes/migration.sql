ALTER TABLE "school_domains"
    DROP CONSTRAINT "school_domains_hostname_normalized_check";

ALTER TABLE "school_domains"
    ADD CONSTRAINT "school_domains_hostname_normalized_check"
    CHECK (
      "hostname" = lower("hostname")
      AND "hostname" ~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?$'
    );
