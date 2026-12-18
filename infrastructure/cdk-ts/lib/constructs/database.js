"use strict";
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
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.DatabaseConstruct = void 0;
const cdk = __importStar(require("aws-cdk-lib"));
const dynamodb = __importStar(require("aws-cdk-lib/aws-dynamodb"));
const constructs_1 = require("constructs");
class DatabaseConstruct extends constructs_1.Construct {
    roomsTable;
    outdoorTable;
    plansTable;
    eventsTable;
    constructor(scope, id) {
        super(scope, id);
        // --- Rooms Table ---
        this.roomsTable = new dynamodb.Table(this, 'RoomsTable', {
            tableName: 'aeroguard-rooms',
            partitionKey: { name: 'PK', type: dynamodb.AttributeType.STRING }, // ROOM#<id>
            sortKey: { name: 'SK', type: dynamodb.AttributeType.STRING }, // PROFILE
            billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
            encryption: dynamodb.TableEncryption.AWS_MANAGED,
            pointInTimeRecovery: false,
            removalPolicy: cdk.RemovalPolicy.DESTROY, // Dev environment — data not critical
        });
        // --- Outdoor Table (with TTL) ---
        this.outdoorTable = new dynamodb.Table(this, 'OutdoorTable', {
            tableName: 'aeroguard-outdoor',
            partitionKey: { name: 'PK', type: dynamodb.AttributeType.STRING }, // CELL#<lat_lon_key>
            sortKey: { name: 'SK', type: dynamodb.AttributeType.STRING }, // VALID#<timestamp>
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
            sortKey: { name: 'SK', type: dynamodb.AttributeType.STRING }, // PLAN#<timestamp>#<uuid>
            billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
            encryption: dynamodb.TableEncryption.AWS_MANAGED,
            pointInTimeRecovery: false,
            removalPolicy: cdk.RemovalPolicy.DESTROY,
        });
        // --- Events Table (Audit Log) ---
        this.eventsTable = new dynamodb.Table(this, 'EventsTable', {
            tableName: 'aeroguard-events',
            partitionKey: { name: 'PK', type: dynamodb.AttributeType.STRING }, // ROOM#<id>
            sortKey: { name: 'SK', type: dynamodb.AttributeType.STRING }, // EVENT#<timestamp>#<uuid>
            billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
            encryption: dynamodb.TableEncryption.AWS_MANAGED,
            pointInTimeRecovery: false,
            removalPolicy: cdk.RemovalPolicy.DESTROY,
        });
    }
}
exports.DatabaseConstruct = DatabaseConstruct;
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiZGF0YWJhc2UuanMiLCJzb3VyY2VSb290IjoiIiwic291cmNlcyI6WyJkYXRhYmFzZS50cyJdLCJuYW1lcyI6W10sIm1hcHBpbmdzIjoiO0FBQUE7Ozs7Ozs7Ozs7Ozs7Ozs7O0dBaUJHOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7QUFFSCxpREFBbUM7QUFDbkMsbUVBQXFEO0FBQ3JELDJDQUF1QztBQUV2QyxNQUFhLGlCQUFrQixTQUFRLHNCQUFTO0lBQzlCLFVBQVUsQ0FBaUI7SUFDM0IsWUFBWSxDQUFpQjtJQUM3QixVQUFVLENBQWlCO0lBQzNCLFdBQVcsQ0FBaUI7SUFFNUMsWUFBWSxLQUFnQixFQUFFLEVBQVU7UUFDdEMsS0FBSyxDQUFDLEtBQUssRUFBRSxFQUFFLENBQUMsQ0FBQztRQUVqQixzQkFBc0I7UUFDdEIsSUFBSSxDQUFDLFVBQVUsR0FBRyxJQUFJLFFBQVEsQ0FBQyxLQUFLLENBQUMsSUFBSSxFQUFFLFlBQVksRUFBRTtZQUN2RCxTQUFTLEVBQUUsaUJBQWlCO1lBQzVCLFlBQVksRUFBRSxFQUFFLElBQUksRUFBRSxJQUFJLEVBQUUsSUFBSSxFQUFFLFFBQVEsQ0FBQyxhQUFhLENBQUMsTUFBTSxFQUFFLEVBQUUsWUFBWTtZQUMvRSxPQUFPLEVBQUUsRUFBRSxJQUFJLEVBQUUsSUFBSSxFQUFFLElBQUksRUFBRSxRQUFRLENBQUMsYUFBYSxDQUFDLE1BQU0sRUFBRSxFQUFRLFVBQVU7WUFDOUUsV0FBVyxFQUFFLFFBQVEsQ0FBQyxXQUFXLENBQUMsZUFBZTtZQUNqRCxVQUFVLEVBQUUsUUFBUSxDQUFDLGVBQWUsQ0FBQyxXQUFXO1lBQ2hELG1CQUFtQixFQUFFLEtBQUs7WUFDMUIsYUFBYSxFQUFFLEdBQUcsQ0FBQyxhQUFhLENBQUMsT0FBTyxFQUFFLHNDQUFzQztTQUNqRixDQUFDLENBQUM7UUFFSCxtQ0FBbUM7UUFDbkMsSUFBSSxDQUFDLFlBQVksR0FBRyxJQUFJLFFBQVEsQ0FBQyxLQUFLLENBQUMsSUFBSSxFQUFFLGNBQWMsRUFBRTtZQUMzRCxTQUFTLEVBQUUsbUJBQW1CO1lBQzlCLFlBQVksRUFBRSxFQUFFLElBQUksRUFBRSxJQUFJLEVBQUUsSUFBSSxFQUFFLFFBQVEsQ0FBQyxhQUFhLENBQUMsTUFBTSxFQUFFLEVBQUUscUJBQXFCO1lBQ3hGLE9BQU8sRUFBRSxFQUFFLElBQUksRUFBRSxJQUFJLEVBQUUsSUFBSSxFQUFFLFFBQVEsQ0FBQyxhQUFhLENBQUMsTUFBTSxFQUFFLEVBQVEsb0JBQW9CO1lBQ3hGLFdBQVcsRUFBRSxRQUFRLENBQUMsV0FBVyxDQUFDLGVBQWU7WUFDakQsVUFBVSxFQUFFLFFBQVEsQ0FBQyxlQUFlLENBQUMsV0FBVztZQUNoRCxtQkFBbUIsRUFBRSxLQUFLO1lBQzFCLG1CQUFtQixFQUFFLFlBQVksRUFBRSxjQUFjO1lBQ2pELGFBQWEsRUFBRSxHQUFHLENBQUMsYUFBYSxDQUFDLE9BQU87U0FDekMsQ0FBQyxDQUFDO1FBRUgsc0JBQXNCO1FBQ3RCLElBQUksQ0FBQyxVQUFVLEdBQUcsSUFBSSxRQUFRLENBQUMsS0FBSyxDQUFDLElBQUksRUFBRSxZQUFZLEVBQUU7WUFDdkQsU0FBUyxFQUFFLGlCQUFpQjtZQUM1QixZQUFZLEVBQUUsRUFBRSxJQUFJLEVBQUUsSUFBSSxFQUFFLElBQUksRUFBRSxRQUFRLENBQUMsYUFBYSxDQUFDLE1BQU0sRUFBRSxFQUFFLFlBQVk7WUFDL0UsT0FBTyxFQUFFLEVBQUUsSUFBSSxFQUFFLElBQUksRUFBRSxJQUFJLEVBQUUsUUFBUSxDQUFDLGFBQWEsQ0FBQyxNQUFNLEVBQUUsRUFBUSwwQkFBMEI7WUFDOUYsV0FBVyxFQUFFLFFBQVEsQ0FBQyxXQUFXLENBQUMsZUFBZTtZQUNqRCxVQUFVLEVBQUUsUUFBUSxDQUFDLGVBQWUsQ0FBQyxXQUFXO1lBQ2hELG1CQUFtQixFQUFFLEtBQUs7WUFDMUIsYUFBYSxFQUFFLEdBQUcsQ0FBQyxhQUFhLENBQUMsT0FBTztTQUN6QyxDQUFDLENBQUM7UUFFSCxtQ0FBbUM7UUFDbkMsSUFBSSxDQUFDLFdBQVcsR0FBRyxJQUFJLFFBQVEsQ0FBQyxLQUFLLENBQUMsSUFBSSxFQUFFLGFBQWEsRUFBRTtZQUN6RCxTQUFTLEVBQUUsa0JBQWtCO1lBQzdCLFlBQVksRUFBRSxFQUFFLElBQUksRUFBRSxJQUFJLEVBQUUsSUFBSSxFQUFFLFFBQVEsQ0FBQyxhQUFhLENBQUMsTUFBTSxFQUFFLEVBQUUsWUFBWTtZQUMvRSxPQUFPLEVBQUUsRUFBRSxJQUFJLEVBQUUsSUFBSSxFQUFFLElBQUksRUFBRSxRQUFRLENBQUMsYUFBYSxDQUFDLE1BQU0sRUFBRSxFQUFRLDJCQUEyQjtZQUMvRixXQUFXLEVBQUUsUUFBUSxDQUFDLFdBQVcsQ0FBQyxlQUFlO1lBQ2pELFVBQVUsRUFBRSxRQUFRLENBQUMsZUFBZSxDQUFDLFdBQVc7WUFDaEQsbUJBQW1CLEVBQUUsS0FBSztZQUMxQixhQUFhLEVBQUUsR0FBRyxDQUFDLGFBQWEsQ0FBQyxPQUFPO1NBQ3pDLENBQUMsQ0FBQztJQUNMLENBQUM7Q0FDRjtBQXRERCw4Q0FzREMiLCJzb3VyY2VzQ29udGVudCI6WyIvKipcbiAqIE1lbWJlciAzIChEZW9uKSDigJQgRHluYW1vREIgdGFibGVzIGNvbnN0cnVjdCBmb3IgQWVyb0d1YXJkIHYyLlxuICpcbiAqIFRhYmxlc1xuICogLS0tLS0tXG4gKiAtIFJvb21zOiBVc2VyIHJvb20gcHJvZmlsZXMgd2l0aCBub3RpZmljYXRpb24gcHJlZmVyZW5jZXNcbiAqIC0gT3V0ZG9vcjogQ2FjaGVkIHdlYXRoZXIgZm9yZWNhc3RzIHdpdGggVFRMICgyNS1ob3VyIGV4cGlyeSlcbiAqIC0gUGxhbnM6IEdlbmVyYXRlZCB3aW5kb3cgb3BlbmluZyBwbGFucyAoc29ydGVkIGJ5IGdlbmVyYXRpb24gdGltZSlcbiAqIC0gRXZlbnRzOiBBcHBlbmQtb25seSBhdWRpdCBsb2cgZm9yIHVzZXIgZmVlZGJhY2sgYW5kIG5vdGlmaWNhdGlvbnNcbiAqXG4gKiBDb3N0IFNhZmV0eVxuICogLS0tLS0tLS0tLS1cbiAqIC0gT24tZGVtYW5kIGJpbGxpbmcgKG5vIHByb3Zpc2lvbmVkIGNhcGFjaXR5KVxuICogLSBBV1MtbWFuYWdlZCBlbmNyeXB0aW9uIChubyBLTVMgQ01LIGNvc3QpXG4gKiAtIE5vIHBvaW50LWluLXRpbWUgcmVjb3ZlcnlcbiAqIC0gTm8gYXV0b21hdGVkIGJhY2t1cHNcbiAqIC0gTm8gZ2xvYmFsIHRhYmxlc1xuICovXG5cbmltcG9ydCAqIGFzIGNkayBmcm9tICdhd3MtY2RrLWxpYic7XG5pbXBvcnQgKiBhcyBkeW5hbW9kYiBmcm9tICdhd3MtY2RrLWxpYi9hd3MtZHluYW1vZGInO1xuaW1wb3J0IHsgQ29uc3RydWN0IH0gZnJvbSAnY29uc3RydWN0cyc7XG5cbmV4cG9ydCBjbGFzcyBEYXRhYmFzZUNvbnN0cnVjdCBleHRlbmRzIENvbnN0cnVjdCB7XG4gIHB1YmxpYyByZWFkb25seSByb29tc1RhYmxlOiBkeW5hbW9kYi5UYWJsZTtcbiAgcHVibGljIHJlYWRvbmx5IG91dGRvb3JUYWJsZTogZHluYW1vZGIuVGFibGU7XG4gIHB1YmxpYyByZWFkb25seSBwbGFuc1RhYmxlOiBkeW5hbW9kYi5UYWJsZTtcbiAgcHVibGljIHJlYWRvbmx5IGV2ZW50c1RhYmxlOiBkeW5hbW9kYi5UYWJsZTtcblxuICBjb25zdHJ1Y3RvcihzY29wZTogQ29uc3RydWN0LCBpZDogc3RyaW5nKSB7XG4gICAgc3VwZXIoc2NvcGUsIGlkKTtcblxuICAgIC8vIC0tLSBSb29tcyBUYWJsZSAtLS1cbiAgICB0aGlzLnJvb21zVGFibGUgPSBuZXcgZHluYW1vZGIuVGFibGUodGhpcywgJ1Jvb21zVGFibGUnLCB7XG4gICAgICB0YWJsZU5hbWU6ICdhZXJvZ3VhcmQtcm9vbXMnLFxuICAgICAgcGFydGl0aW9uS2V5OiB7IG5hbWU6ICdQSycsIHR5cGU6IGR5bmFtb2RiLkF0dHJpYnV0ZVR5cGUuU1RSSU5HIH0sIC8vIFJPT00jPGlkPlxuICAgICAgc29ydEtleTogeyBuYW1lOiAnU0snLCB0eXBlOiBkeW5hbW9kYi5BdHRyaWJ1dGVUeXBlLlNUUklORyB9LCAgICAgICAvLyBQUk9GSUxFXG4gICAgICBiaWxsaW5nTW9kZTogZHluYW1vZGIuQmlsbGluZ01vZGUuUEFZX1BFUl9SRVFVRVNULFxuICAgICAgZW5jcnlwdGlvbjogZHluYW1vZGIuVGFibGVFbmNyeXB0aW9uLkFXU19NQU5BR0VELFxuICAgICAgcG9pbnRJblRpbWVSZWNvdmVyeTogZmFsc2UsXG4gICAgICByZW1vdmFsUG9saWN5OiBjZGsuUmVtb3ZhbFBvbGljeS5ERVNUUk9ZLCAvLyBEZXYgZW52aXJvbm1lbnQg4oCUIGRhdGEgbm90IGNyaXRpY2FsXG4gICAgfSk7XG5cbiAgICAvLyAtLS0gT3V0ZG9vciBUYWJsZSAod2l0aCBUVEwpIC0tLVxuICAgIHRoaXMub3V0ZG9vclRhYmxlID0gbmV3IGR5bmFtb2RiLlRhYmxlKHRoaXMsICdPdXRkb29yVGFibGUnLCB7XG4gICAgICB0YWJsZU5hbWU6ICdhZXJvZ3VhcmQtb3V0ZG9vcicsXG4gICAgICBwYXJ0aXRpb25LZXk6IHsgbmFtZTogJ1BLJywgdHlwZTogZHluYW1vZGIuQXR0cmlidXRlVHlwZS5TVFJJTkcgfSwgLy8gQ0VMTCM8bGF0X2xvbl9rZXk+XG4gICAgICBzb3J0S2V5OiB7IG5hbWU6ICdTSycsIHR5cGU6IGR5bmFtb2RiLkF0dHJpYnV0ZVR5cGUuU1RSSU5HIH0sICAgICAgIC8vIFZBTElEIzx0aW1lc3RhbXA+XG4gICAgICBiaWxsaW5nTW9kZTogZHluYW1vZGIuQmlsbGluZ01vZGUuUEFZX1BFUl9SRVFVRVNULFxuICAgICAgZW5jcnlwdGlvbjogZHluYW1vZGIuVGFibGVFbmNyeXB0aW9uLkFXU19NQU5BR0VELFxuICAgICAgcG9pbnRJblRpbWVSZWNvdmVyeTogZmFsc2UsXG4gICAgICB0aW1lVG9MaXZlQXR0cmlidXRlOiAnZXhwaXJlc19hdCcsIC8vIDI1LWhvdXIgVFRMXG4gICAgICByZW1vdmFsUG9saWN5OiBjZGsuUmVtb3ZhbFBvbGljeS5ERVNUUk9ZLFxuICAgIH0pO1xuXG4gICAgLy8gLS0tIFBsYW5zIFRhYmxlIC0tLVxuICAgIHRoaXMucGxhbnNUYWJsZSA9IG5ldyBkeW5hbW9kYi5UYWJsZSh0aGlzLCAnUGxhbnNUYWJsZScsIHtcbiAgICAgIHRhYmxlTmFtZTogJ2Flcm9ndWFyZC1wbGFucycsXG4gICAgICBwYXJ0aXRpb25LZXk6IHsgbmFtZTogJ1BLJywgdHlwZTogZHluYW1vZGIuQXR0cmlidXRlVHlwZS5TVFJJTkcgfSwgLy8gUk9PTSM8aWQ+XG4gICAgICBzb3J0S2V5OiB7IG5hbWU6ICdTSycsIHR5cGU6IGR5bmFtb2RiLkF0dHJpYnV0ZVR5cGUuU1RSSU5HIH0sICAgICAgIC8vIFBMQU4jPHRpbWVzdGFtcD4jPHV1aWQ+XG4gICAgICBiaWxsaW5nTW9kZTogZHluYW1vZGIuQmlsbGluZ01vZGUuUEFZX1BFUl9SRVFVRVNULFxuICAgICAgZW5jcnlwdGlvbjogZHluYW1vZGIuVGFibGVFbmNyeXB0aW9uLkFXU19NQU5BR0VELFxuICAgICAgcG9pbnRJblRpbWVSZWNvdmVyeTogZmFsc2UsXG4gICAgICByZW1vdmFsUG9saWN5OiBjZGsuUmVtb3ZhbFBvbGljeS5ERVNUUk9ZLFxuICAgIH0pO1xuXG4gICAgLy8gLS0tIEV2ZW50cyBUYWJsZSAoQXVkaXQgTG9nKSAtLS1cbiAgICB0aGlzLmV2ZW50c1RhYmxlID0gbmV3IGR5bmFtb2RiLlRhYmxlKHRoaXMsICdFdmVudHNUYWJsZScsIHtcbiAgICAgIHRhYmxlTmFtZTogJ2Flcm9ndWFyZC1ldmVudHMnLFxuICAgICAgcGFydGl0aW9uS2V5OiB7IG5hbWU6ICdQSycsIHR5cGU6IGR5bmFtb2RiLkF0dHJpYnV0ZVR5cGUuU1RSSU5HIH0sIC8vIFJPT00jPGlkPlxuICAgICAgc29ydEtleTogeyBuYW1lOiAnU0snLCB0eXBlOiBkeW5hbW9kYi5BdHRyaWJ1dGVUeXBlLlNUUklORyB9LCAgICAgICAvLyBFVkVOVCM8dGltZXN0YW1wPiM8dXVpZD5cbiAgICAgIGJpbGxpbmdNb2RlOiBkeW5hbW9kYi5CaWxsaW5nTW9kZS5QQVlfUEVSX1JFUVVFU1QsXG4gICAgICBlbmNyeXB0aW9uOiBkeW5hbW9kYi5UYWJsZUVuY3J5cHRpb24uQVdTX01BTkFHRUQsXG4gICAgICBwb2ludEluVGltZVJlY292ZXJ5OiBmYWxzZSxcbiAgICAgIHJlbW92YWxQb2xpY3k6IGNkay5SZW1vdmFsUG9saWN5LkRFU1RST1ksXG4gICAgfSk7XG4gIH1cbn1cbiJdfQ==