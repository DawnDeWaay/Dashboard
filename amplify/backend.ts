import { defineBackend } from '@aws-amplify/backend';
import { CfnFunction } from 'aws-cdk-lib/aws-lambda';
import { IAspect, Aspects } from 'aws-cdk-lib';
import type { IConstruct } from 'constructs';
import { auth } from './auth/resource.js';
import { data } from './data/resource.js';

const backend = defineBackend({
  auth,
  data,
});

/**
 * Workaround for AWS accounts with the default 512 MB per-Lambda memory quota.
 *
 * The Amplify `data` stack internally uses CDK's `BucketDeployment`, which
 * provisions a helper Lambda with 1536 MB of memory to upload the GraphQL
 * schema assets. On accounts that have not had their Lambda memory quota
 * raised, CloudFormation rejects that function with:
 *   "'MemorySize' value failed to satisfy constraint:
 *    Member must have value less than or equal to 512".
 *
 * This aspect walks every stack in the backend and clamps any Lambda whose
 * memory size exceeds 512 MB down to 512 MB, allowing the deploy to succeed.
 * The BucketDeployment helper still works at 512 MB for typical schema sizes.
 *
 * Long-term fix: request a Lambda memory quota increase in AWS Service Quotas
 * ("AWS Lambda" -> "Concurrent executions" is unrelated; look for the
 * per-function memory limit) and remove this aspect.
 */
class ClampLambdaMemoryAspect implements IAspect {
  constructor(private readonly maxMemoryMb: number) {}

  public visit(node: IConstruct): void {
    if (node instanceof CfnFunction) {
      const current = node.memorySize;
      if (typeof current === 'number' && current > this.maxMemoryMb) {
        node.memorySize = this.maxMemoryMb;
      }
    }
  }
}

Aspects.of(backend.data.stack).add(new ClampLambdaMemoryAspect(512));
