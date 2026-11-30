export interface PresignedUpload {
  key: string;
  url: string;
  method: 'PUT';
  headers: Record<string, string>;
  expiresAt: Date;
}

/** File storage port. Clients upload and download directly; files never pass through the API. */
export interface FileStorage {
  createUploadUrl(input: {
    key: string;
    contentType: string;
    contentLength: number;
    expiresInSeconds?: number;
  }): Promise<PresignedUpload>;
  createDownloadUrl(key: string, expiresInSeconds?: number): Promise<string>;
}
