/**
 * Member 3 (Deon) — DynamoDB tables construct for AeroGuard v2.
 *
 * Tables
 * ------
 * - Rooms: User room profiles with notification preferences
 * - Outdoor: Cached weather forecasts with TTL (25-hour expiry)
 * - Plans: Generated window opening plans (sorted by generation time)
 * - Events: Append-only audit log for user feedback and notifications
 *
 * Cost Safety
 * -----------
 * - On-demand billing (no provisioned capacity)
 * - AWS-managed encryption (no KMS CMK cost)
 * - No point-in-time recovery
 * - No automated backups
 * - No global tables
 */

import * as cdk from 'aws-cdk-lib';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import { Construct } from 'constructs';

export class DatabaseConstruct extends Construct {
  public readonly roomsTable: dynamodb.Table;
  public readonly outdoorTable: dynamodb.Table;
  public readonly plansTable: dynamodb.Table;
  public readonly eventsTable: dynamodb.Table;

  constructor(scope: Construct, id: string) {
    super(scope, id);

    // --- Rooms Table ---
    this.roomsTable = new dynamodb.Table(this, 'RoomsTable', {
      tableName: 'aeroguard-rooms',
      partitionKey: { name: 'PK', type: dynamodb.AttributeType.STRING }, // ROOM#<id>
      sortKey: { name: 'SK', type: dynamodb.AttributeType.STRING },       // PROFILE
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      encryption: dynamodb.TableEncryption.AWS_MANAGED,
      pointInTimeRecovery: false,
      removalPolicy: cdk.RemovalPolicy.DESTROY, // Dev environment — data not critical
    });

    // --- Outdoor Table (with TTL) ---
    this.outdoorTable = new dynamodb.Table(this, 'OutdoorTable', {
      tableName: 'aeroguard-outdoor',
      partitionKey: { name: 'PK', type: dynamodb.AttributeType.STRING }, // CELL#<lat_lon_key>
      sortKey: { name: 'SK', type: dynamodb.AttributeType.STRING },       // VALID#<timestamp>
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      encryption: dynamodb.TableEncryption.AWS_MANAGED,
      pointInTimeRecovery: false,
      timeToLiveAttribute: 'expires_at', // 25-hour TTL
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    // --- Plans Table ---
    this.plansTable = new dynamodb.Table(this, 'PlansTable', {
      tableName: 'aeroguard-plans',
      partitionKey: { name: 'PK', type: dynamodb.AttributeType.STRING }, // ROOM#<id>
      sortKey: { name: 'SK', type: dynamodb.AttributeType.STRING },       // PLAN#<timestamp>#<uuid>
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      encryption: dynamodb.TableEncryption.AWS_MANAGED,
      pointInTimeRecovery: false,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    // --- Events Table (Audit Log) ---
    this.eventsTable = new dynamodb.Table(this, 'EventsTable', {
      tableName: 'aeroguard-events',
      partitionKey: { name: 'PK', type: dynamodb.AttributeType.STRING }, // ROOM#<id>
      sortKey: { name: 'SK', type: dynamodb.AttributeType.STRING },       // EVENT#<timestamp>#<uuid>
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      encryption: dynamodb.TableEncryption.AWS_MANAGED,
      pointInTimeRecovery: false,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });
  }
}
