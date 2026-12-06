import { isBranchName } from "@sharadox/account-web-library/branch-check";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  NoSuchKey,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { awsCredentialsProvider } from "@vercel/oidc-aws-credentials-provider";
import type { AmazonS3FileStorageOptions } from "@sharadox/account-web-library/amazon-s3-file-storage/type";
import type { FileStorage, ListedObject } from "@sharadox/account-web-library/file-storage/type";

/**
 * Files in a private S3 bucket, reached with the deployment's own short-lived identity: the Vercel OIDC token is
 * exchanged for the role's credentials (no stored key). Keys are whole object keys (`fileKey`), so each branch's
 * files sit under its own folder (`<branch>/…`). The role needs `s3:PutObject`, `s3:GetObject` and `s3:DeleteObject` on
 * the branch's objects and `s3:ListBucket` on its prefix (listing also makes a missing object read as missing, not
 * forbidden). Objects are immutable: a new file gets a new key, so they are cached for a year.
 *
 * @example
 * const storage = createAmazonS3FileStorage({ bucket: "luis-pires-decor-web-application", roleArn });
 */
export function createAmazonS3FileStorage({
  bucket,
  region = "us-east-1",
  roleArn,
}: AmazonS3FileStorageOptions): FileStorage {
  const client = new S3Client({ region, credentials: awsCredentialsProvider({ roleArn }) });
  return {
    put: async (key, bytes, contentType) => {
      await client.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: bytes,
          ContentType: contentType,
          CacheControl: "public, max-age=31536000, immutable",
        }),
      );
    },
    get: async (key) => {
      try {
        const object = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
        return { bytes: await object.Body!.transformToByteArray(), contentType: object.ContentType! };
      } catch (error) {
        if (error instanceof NoSuchKey) return undefined;
        throw error;
      }
    },
    remove: async (key) => {
      await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
    },
    list: async (prefix) => {
      const listed: ListedObject[] = [];
      let token: string | undefined;
      do {
        const page = await client.send(
          new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, ContinuationToken: token }),
        );
        for (const object of page.Contents ?? []) listed.push({ key: object.Key!, lastModified: object.LastModified! });
        token = page.IsTruncated ? page.NextContinuationToken : undefined;
      } while (token);
      return listed;
    },
  };
}

const required = (environment: Record<string, string | undefined>, name: string) => {
  const value = environment[name];
  if (!value) throw new Error(`${name} is missing`);
  return value;
};

/**
 * The Application's S3 file storage, configured by the deployment's environment: `FILE_STORAGE_AMAZON_S3_BUCKET`
 * (the bucket is the Application, for example `luis-pires-decor-web-application`), `FILE_STORAGE_AMAZON_S3_REGION`
 * (`us-east-1`) and `FILE_STORAGE_AMAZON_S3_ROLE` (the role taken with the Vercel OIDC identity). Throws naming the
 * first one missing.
 *
 * @example
 * const fileStorage = amazonS3FileStorageFromEnvironment();
 */
export function amazonS3FileStorageFromEnvironment(
  environment: Record<string, string | undefined> = process.env,
): FileStorage {
  return createAmazonS3FileStorage({
    bucket: required(environment, "FILE_STORAGE_AMAZON_S3_BUCKET"),
    region: required(environment, "FILE_STORAGE_AMAZON_S3_REGION"),
    roleArn: required(environment, "FILE_STORAGE_AMAZON_S3_ROLE"),
  });
}

/**
 * The git branch a deployment's files belong to, for the account server's `application.branch`: `FILE_STORAGE_BRANCH`,
 * else `VERCEL_GIT_COMMIT_REF` (the branch Vercel built: `index`, `development`, `<feature>.development`), validated
 * as a branch name (anything else throws).
 *
 * @example
 * const server = { …, application: { identifier: "luis-pires-decor", branch: fileStorageBranch() } };
 */
export function fileStorageBranch(environment: Record<string, string | undefined> = process.env): string {
  const value = environment.FILE_STORAGE_BRANCH || environment.VERCEL_GIT_COMMIT_REF || "";
  if (!isBranchName(value)) throw new Error("FILE_STORAGE_BRANCH (or VERCEL_GIT_COMMIT_REF) must be a branch name");
  return value;
}
