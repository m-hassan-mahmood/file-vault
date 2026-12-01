import { a, defineData, type ClientSchema } from '@aws-amplify/backend';

/**
 * File metadata stored in DynamoDB through AppSync (GraphQL).
 * Each record is private to its owner; Admins can read and delete all records.
 */
const schema = a.schema({
  FileRecord: a
    .model({
      name: a.string().required(),
      key: a.string().required(),
      size: a.integer().required(),
      contentType: a.string(),
      // Owners can read their owner field but never reassign it.
      owner: a
        .string()
        .authorization((allow) => [allow.owner().to(['read', 'delete']), allow.group('Admins').to(['read'])]),
    })
    .authorization((allow) => [allow.owner(), allow.group('Admins').to(['read', 'delete'])]),
});

export type Schema = ClientSchema<typeof schema>;

export const data = defineData({
  schema,
  authorizationModes: {
    defaultAuthorizationMode: 'userPool',
  },
});
