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
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import { Construct } from 'constructs';
export declare class DatabaseConstruct extends Construct {
    readonly roomsTable: dynamodb.Table;
    readonly outdoorTable: dynamodb.Table;
    readonly plansTable: dynamodb.Table;
    readonly eventsTable: dynamodb.Table;
    constructor(scope: Construct, id: string);
}
