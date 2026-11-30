export function s3ClientOptions(
  requireEnv: (name: string) => string,
  pathStyle = process.env["AWS_S3_FORCE_PATH_STYLE"],
) {
  if (
    pathStyle !== undefined &&
    pathStyle !== "true" &&
    pathStyle !== "false"
  ) {
    throw new Error("AWS_S3_FORCE_PATH_STYLE must be true or false.");
  }

  return {
    region: requireEnv("AWS_REGION"),
    endpoint: requireEnv("AWS_ENDPOINT_URL_S3"),
    credentials: {
      accessKeyId: requireEnv("AWS_ACCESS_KEY_ID"),
      secretAccessKey: requireEnv("AWS_SECRET_ACCESS_KEY"),
    },
    forcePathStyle: pathStyle !== "false",
    // Presigned browser PUTs must not sign a checksum of the empty command body.
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  } as const;
}
