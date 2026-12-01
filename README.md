# File Vault

A serverless file saving app on AWS, built for the Introduction to Cloud Computing final project (21L-7585, FAST-NU Lahore, Fall 2026).

**Live:** https://main.d27on6msjkk45h.amplifyapp.com

Signed-in users upload, list, open and delete their own files. Everything runs in `ap-southeast-2` on the AWS Free plan.

## Architecture

| Part              | Service                                                                            |
| ----------------- | ---------------------------------------------------------------------------------- |
| Hosting and CI/CD | AWS Amplify Hosting (Gen 2), `amplify.yml`                                         |
| Sign-in           | Amazon Cognito user pool, groups `Admins` and `Users`                              |
| Default group     | Post Confirmation Lambda (`amplify/auth/post-confirmation`)                        |
| REST API          | API Gateway + Lambda `file-url` (`amplify/functions/file-url`), Cognito authorizer |
| Files             | Private S3 bucket, 5-minute presigned URLs, 10 MB limit                            |
| GraphQL API       | AWS AppSync + DynamoDB (`FileRecord`, owner-based access)                          |
| Monitoring        | CloudWatch dashboard `file-vault`, alarm `file-vault-lambda-errors`                |

The API Gateway, CloudWatch and AppSync logging pieces are custom CDK in `amplify/backend.ts`.

## Run locally

Requires Node.js 22+ and AWS credentials.

```bash
npm ci
npx ampx sandbox --once   # deploys a personal backend and writes amplify_outputs.json
npm run dev
```

## Checks

```bash
npm run lint           # oxlint
npm run format:check   # Prettier
npm audit --omit=dev
```

GitHub Actions (`.github/workflows/ci.yml`) also runs Gitleaks and CodeQL on every push and pull request.

## Deploy

Pushes to `main` deploy through Amplify Hosting using `amplify.yml` (backend with `ampx pipeline-deploy`, then the Vite build).
