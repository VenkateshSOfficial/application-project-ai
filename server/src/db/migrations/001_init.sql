CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  first_name    varchar(50)  NOT NULL,
  last_name     varchar(50)  NOT NULL,
  email         varchar(254) NOT NULL UNIQUE,
  password_hash text         NOT NULL,
  created_at    timestamptz  NOT NULL DEFAULT now()
);

CREATE TABLE sessions (
  token_hash char(64)    PRIMARY KEY,
  user_id    uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX sessions_user_id_idx ON sessions (user_id);
CREATE INDEX sessions_expires_at_idx ON sessions (expires_at);

CREATE TABLE categories (
  id         smallint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  slug       varchar(40) NOT NULL UNIQUE,
  name       varchar(60) NOT NULL,
  sort_order smallint    NOT NULL
);

CREATE TABLE products (
  id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  slug        varchar(80)  NOT NULL UNIQUE,
  category_id smallint     NOT NULL REFERENCES categories (id),
  name        varchar(120) NOT NULL,
  price_minor integer      NOT NULL CHECK (price_minor >= 0),
  rating      numeric(2,1) NULL CHECK (rating BETWEEN 0 AND 5),
  image_url   text         NULL,
  image_alt   varchar(160) NOT NULL
);
CREATE INDEX products_category_id_idx ON products (category_id);

CREATE TABLE cart_items (
  user_id    uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  product_id integer     NOT NULL REFERENCES products (id),
  quantity   integer     NOT NULL CHECK (quantity BETWEEN 1 AND 99),
  added_at   timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, product_id)
);
