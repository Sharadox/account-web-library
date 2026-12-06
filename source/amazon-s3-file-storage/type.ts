/** Where an Application's files are kept in S3. */
export interface AmazonS3FileStorageOptions {
  /** The bucket, which is the Application (`luis-pires-decor-web-application`). */
  bucket: string;
  /** `us-east-1` by default. */
  region?: string;
  /** The role the deployment takes with its own Vercel OIDC identity (no stored key). */
  roleArn: string;
}
