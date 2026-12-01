import { defineAuth } from '@aws-amplify/backend';
import { postConfirmation } from './post-confirmation/resource';

/**
 * Cognito user pool with email sign-in and two groups.
 * New users are added to "Users" by the Post Confirmation trigger.
 * Google sign-in can be added under loginWith.externalProviders once a
 * Google OAuth client exists (see README).
 */
export const auth = defineAuth({
  loginWith: {
    email: true,
  },
  groups: ['Admins', 'Users'],
  triggers: {
    postConfirmation,
  },
  access: (allow) => [allow.resource(postConfirmation).to(['addUserToGroup'])],
});
