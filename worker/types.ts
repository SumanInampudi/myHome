export type SessionUser = {
  id: string;
  name: string;
  email: string;
};

export type Env = {
  DB: D1Database;
  RECEIPTS: R2Bucket;
  SIGNUP_CODE: string;
};

export type AppEnv = {
  Bindings: Env;
  Variables: {
    user: SessionUser;
  };
};
