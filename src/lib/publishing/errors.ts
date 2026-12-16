import { AuthError } from "@/lib/auth/errors";
import { StorageError } from "@/lib/storage/types";

export class PublishError extends AuthError {
  constructor(
    message: string,
    status = 400,
    code = "PUBLISH_ERROR",
    details?: Record<string, unknown>,
  ) {
    super(message, status, code, details);
    this.name = "PublishError";
  }
}

export function mapStorageErrorToPublishError(err: unknown): never {
  if (err instanceof StorageError) {
    throw new PublishError(err.message, err.status, err.code, err.details);
  }
  if (err instanceof PublishError || err instanceof AuthError) {
    throw err;
  }
  throw new PublishError(
    "Failed to store immutable release artifact.",
    502,
    "STORAGE_IO_ERROR",
  );
}
