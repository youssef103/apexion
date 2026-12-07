import "dotenv/config";
import pgvector from "@prisma/orm-extension-pgvector/control";
import {
  defineConfig as ormConfig,
  postgres15,
  postgresDriver,
} from "@prisma/orm-postgres/config";
import { definePrismaConfig } from "prisma/config";

const connection = process.env["DATABASE_URL_UNPOOLED"];

export default definePrismaConfig({
  parent: false,
  orm: ormConfig({
    contract: {
      path: "./src/prisma/contract.prisma",
      requiredCapabilities: [...postgres15, ...postgresDriver],
    },
    extensions: [pgvector],
    migrations: { dir: "./migrations" },
    ...(connection ? { db: { connection } } : {}),
  }),
  skills: {
    check: false,
  },
});
