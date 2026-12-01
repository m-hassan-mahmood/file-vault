import { defineBackend } from '@aws-amplify/backend';
import { Duration } from 'aws-cdk-lib';
import * as apigateway from 'aws-cdk-lib/aws-apigateway';
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as logs from 'aws-cdk-lib/aws-logs';
import { auth } from './auth/resource';
import { postConfirmation } from './auth/post-confirmation/resource';
import { data } from './data/resource';
import { storage } from './storage/resource';
import { fileUrl } from './functions/file-url/resource';
import { ALLOWED_ORIGINS, DEPLOYMENT_SUFFIX } from './origins';

const DASHBOARD_NAME = `file-vault-${DEPLOYMENT_SUFFIX}`;

const backend = defineBackend({
  auth,
  postConfirmation,
  data,
  storage,
  fileUrl,
});

// No guest (unauthenticated) identities: every request needs a signed-in user.
backend.auth.resources.cfnResources.cfnIdentityPool.allowUnauthenticatedIdentities = false;

// Keep Lambda logs for 30 days instead of forever.
for (const [id, fn] of [
  ['FileUrlLogs', backend.fileUrl.resources.lambda],
  ['PostConfirmationLogs', backend.postConfirmation.resources.lambda],
] as const) {
  new logs.LogRetention(fn.stack, id, {
    logGroupName: `/aws/lambda/${fn.functionName}`,
    retention: logs.RetentionDays.ONE_MONTH,
  });
}

// ---------- REST API: API Gateway + Lambda, protected by Cognito ----------
const apiStack = backend.createStack('FileApiStack');
const accessLogs = new logs.LogGroup(apiStack, 'RestApiAccessLogs', {
  retention: logs.RetentionDays.ONE_MONTH,
});

const api = new apigateway.RestApi(apiStack, 'FileRestApi', {
  restApiName: 'file-vault-api',
  cloudWatchRole: true,
  deployOptions: {
    stageName: 'v1',
    throttlingRateLimit: 20,
    throttlingBurstLimit: 40,
    metricsEnabled: true,
    accessLogDestination: new apigateway.LogGroupLogDestination(accessLogs),
    accessLogFormat: apigateway.AccessLogFormat.jsonWithStandardFields(),
  },
  defaultCorsPreflightOptions: {
    allowOrigins: ALLOWED_ORIGINS,
    allowMethods: ['POST', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization'],
  },
});

// CORS headers on gateway-generated errors (e.g. 401 from the authorizer) so the browser can read them.
for (const [id, type] of [
  ['Default4xx', apigateway.ResponseType.DEFAULT_4XX],
  ['Default5xx', apigateway.ResponseType.DEFAULT_5XX],
] as const) {
  api.addGatewayResponse(id, {
    type,
    responseHeaders: { 'Access-Control-Allow-Origin': `'${ALLOWED_ORIGINS[0]}'` },
  });
}

const authorizer = new apigateway.CognitoUserPoolsAuthorizer(apiStack, 'CognitoAuthorizer', {
  cognitoUserPools: [backend.auth.resources.userPool],
});
const integration = new apigateway.LambdaIntegration(backend.fileUrl.resources.lambda);
const files = api.root.addResource('files');
for (const route of ['upload-url', 'download-url', 'delete']) {
  files.addResource(route).addMethod('POST', integration, {
    authorizer,
    authorizationType: apigateway.AuthorizationType.COGNITO,
  });
}

// ---------- AppSync logging ----------
const { cfnGraphqlApi } = backend.data.resources.cfnResources;
const appSyncLogRole = new iam.Role(backend.data.stack, 'AppSyncLogRole', {
  assumedBy: new iam.ServicePrincipal('appsync.amazonaws.com'),
  managedPolicies: [iam.ManagedPolicy.fromAwsManagedPolicyName('service-role/AWSAppSyncPushToCloudWatchLogs')],
});
cfnGraphqlApi.logConfig = {
  cloudWatchLogsRoleArn: appSyncLogRole.roleArn,
  fieldLogLevel: 'ERROR',
  excludeVerboseContent: true,
};

// ---------- CloudWatch dashboard and alarm ----------
const monitoringStack = backend.createStack('MonitoringStack');
const fileFn = backend.fileUrl.resources.lambda;
const confirmFn = backend.postConfirmation.resources.lambda;
const apiId = backend.data.resources.graphqlApi.apiId;
const period = Duration.minutes(5);

const appSyncMetric = (metricName: string, statistic = 'Sum') =>
  new cloudwatch.Metric({
    namespace: 'AWS/AppSync',
    metricName,
    dimensionsMap: { GraphQLAPIId: apiId },
    statistic,
    period,
  });

const lambdaErrorAlarm = new cloudwatch.Alarm(monitoringStack, 'FileUrlLambdaErrors', {
  alarmName: `file-vault-lambda-errors-${DEPLOYMENT_SUFFIX}`,
  alarmDescription: 'file-url Lambda returned errors in the last 5 minutes',
  metric: fileFn.metricErrors({ period }),
  threshold: 1,
  evaluationPeriods: 1,
  comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
  treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
});

const dashboard = new cloudwatch.Dashboard(monitoringStack, 'FileVaultDashboard', {
  dashboardName: DASHBOARD_NAME,
});
dashboard.addWidgets(
  new cloudwatch.AlarmStatusWidget({ title: 'Alarms', alarms: [lambdaErrorAlarm], width: 24, height: 3 }),
  new cloudwatch.GraphWidget({
    title: 'file-url Lambda',
    left: [fileFn.metricInvocations({ period }), fileFn.metricErrors({ period })],
    right: [fileFn.metricDuration({ period })],
    width: 12,
  }),
  new cloudwatch.GraphWidget({
    title: 'post-confirmation Lambda',
    left: [confirmFn.metricInvocations({ period }), confirmFn.metricErrors({ period })],
    width: 12,
  }),
  new cloudwatch.GraphWidget({
    title: 'REST API (API Gateway)',
    left: [api.metricCount({ period }), api.metricClientError({ period }), api.metricServerError({ period })],
    right: [api.metricLatency({ period })],
    width: 12,
  }),
  new cloudwatch.GraphWidget({
    title: 'GraphQL API (AppSync)',
    left: [appSyncMetric('4XXError'), appSyncMetric('5XXError')],
    right: [appSyncMetric('Latency', 'Average')],
    width: 12,
  }),
);

backend.addOutput({
  custom: {
    restApiUrl: api.url,
    dashboardName: DASHBOARD_NAME,
    alarmName: lambdaErrorAlarm.alarmName,
  },
});
