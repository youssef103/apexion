import { auth } from "@/platform/auth/server";

export const { GET, POST, PUT, PATCH, DELETE } = auth.handler();
