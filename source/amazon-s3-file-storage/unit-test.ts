import { beforeEach, expect, test, vi } from "vitest";

const sent = vi.hoisted(() => [] as { name: string; input: Record<string, unknown> }[]);
const stored = vi.hoisted(() => new Map<string, Uint8Array>());
const clients = vi.hoisted(() => [] as Record<string, unknown>[]);
const failure = vi.hoisted(() => ({ next: undefined as Error | undefined }));
vi.mock("@aws-sdk/client-s3", () => {
  class NoSuchKey extends Error {}
  const command = (name: string) =>
    class {
      input: Record<string, unknown>;
      name = name;
      constructor(input: Record<string, unknown>) {
        this.input = input;
      }
    };
  return {
    PutObjectCommand: command("put"),
    GetObjectCommand: command("get"),
    DeleteObjectCommand: command("delete"),
    NoSuchKey,
    S3Client: class {
      constructor(configuration: Record<string, unknown>) {
        clients.push(configuration);
      }
      async send(command: { name: string; input: Record<string, unknown> }) {
        sent.push(command);
        if (failure.next) {
          const error = failure.next;
          failure.next = undefined;
          throw error;
        }
        const key = String(command.input.Key);
        if (command.name === "put") stored.set(key, command.input.Body as Uint8Array);
        if (command.name === "delete") stored.delete(key);
        if (command.name === "get") {
          const bytes = stored.get(key);
          if (!bytes) throw new NoSuchKey("missing");
          return { ContentType: "image/png", Body: { transformToByteArray: async () => bytes } };
        }
        return {};
      }
    },
  };
});
vi.mock("@vercel/oidc-aws-credentials-provider", () => ({
  awsCredentialsProvider: (options: { roleArn: string }) => ({ provider: options.roleArn }),
}));
const { amazonS3FileStorageFromEnvironment, createAmazonS3FileStorage, fileStorageBranch } =
  await import("@sharadox/account-web-library/amazon-s3-file-storage");

beforeEach(() => {
  sent.length = 0;
  stored.clear();
  clients.length = 0;
});

const roleArn = "arn:aws:iam::123456789012:role/sharadox/storage/luis-pires-decor";
const key = "development/account/avatar/0193.png";

test("stores, reads and deletes objects in the Application's bucket through the deployment's own role", async () => {
  const storage = createAmazonS3FileStorage({ bucket: "luis-pires-decor-web-application", roleArn });
  expect(clients[0]).toEqual({ region: "us-east-1", credentials: { provider: roleArn } });
  await storage.put(key, new Uint8Array([1, 2]), "image/png");
  expect(sent[0]).toEqual({
    name: "put",
    input: {
      Bucket: "luis-pires-decor-web-application",
      Key: key,
      Body: new Uint8Array([1, 2]),
      ContentType: "image/png",
      CacheControl: "public, max-age=31536000, immutable",
    },
  });
  expect(await storage.get(key)).toEqual({ bytes: new Uint8Array([1, 2]), contentType: "image/png" });
  await storage.remove(key);
  expect(sent[2]).toEqual({ name: "delete", input: { Bucket: "luis-pires-decor-web-application", Key: key } });
  expect(await storage.get(key)).toBeUndefined();
});

test("another region when configured; other errors are thrown", async () => {
  const storage = createAmazonS3FileStorage({ bucket: "b", region: "eu-west-1", roleArn });
  expect(clients[0]).toMatchObject({ region: "eu-west-1" });
  failure.next = new Error("denied");
  await expect(storage.get(key)).rejects.toThrow("denied");
});

test("reads its bucket, region and role from the environment, naming what is missing", () => {
  amazonS3FileStorageFromEnvironment({
    FILE_STORAGE_AMAZON_S3_BUCKET: "luis-pires-decor-web-application",
    FILE_STORAGE_AMAZON_S3_REGION: "us-east-1",
    FILE_STORAGE_AMAZON_S3_ROLE: roleArn,
  });
  expect(clients[0]).toEqual({ region: "us-east-1", credentials: { provider: roleArn } });
  expect(() =>
    amazonS3FileStorageFromEnvironment({
      FILE_STORAGE_AMAZON_S3_BUCKET: "b",
      FILE_STORAGE_AMAZON_S3_REGION: "us-east-1",
    }),
  ).toThrow("FILE_STORAGE_AMAZON_S3_ROLE is missing");
  expect(() => amazonS3FileStorageFromEnvironment({})).toThrow("FILE_STORAGE_AMAZON_S3_BUCKET is missing");
  process.env.FILE_STORAGE_AMAZON_S3_BUCKET = "";
  expect(() => amazonS3FileStorageFromEnvironment()).toThrow("FILE_STORAGE_AMAZON_S3_BUCKET is missing");
});

test("the branch the files belong to: FILE_STORAGE_BRANCH, else the deployment's git branch, validated", () => {
  expect(fileStorageBranch({ FILE_STORAGE_BRANCH: "index" })).toBe("index");
  expect(fileStorageBranch({ VERCEL_GIT_COMMIT_REF: "punishment.development" })).toBe("punishment.development");
  expect(fileStorageBranch({ FILE_STORAGE_BRANCH: "development", VERCEL_GIT_COMMIT_REF: "x.development" })).toBe(
    "development",
  );
  expect(() => fileStorageBranch({ FILE_STORAGE_BRANCH: "Main/Branch" })).toThrow(
    "FILE_STORAGE_BRANCH (or VERCEL_GIT_COMMIT_REF) must be a branch name",
  );
  delete process.env.FILE_STORAGE_BRANCH;
  delete process.env.VERCEL_GIT_COMMIT_REF;
  expect(() => fileStorageBranch()).toThrow("must be a branch name");
});
