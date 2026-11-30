import "server-only";
import { S3Client } from "@aws-sdk/client-s3";
import { s3ClientOptions } from "@systemcraft/shared/s3-config";
import { requireEnv } from "./env";

let client: S3Client | undefined;

export function storageClient(): S3Client {
  client ??= new S3Client(s3ClientOptions(requireEnv));
  return client;
}
