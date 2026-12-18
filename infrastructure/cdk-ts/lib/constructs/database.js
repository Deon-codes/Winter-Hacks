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
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiZGF0YWJhc2UuanMiLCJzb3VyY2VSb290IjoiIiwic291cmNlcyI6WyJkYXRhYmFzZS50cyJdLCJuYW1lcyI6W10sIm1hcHBpbmdzIjoiO0FBQUE7Ozs7Ozs7Ozs7Ozs7Ozs7O0dBaUJHOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7QUFFSCxpREFBbUM7QUFDbkMsbUVBQXFEO0FBQ3JELDJDQUF1QztBQUV2QyxNQUFhLGlCQUFrQixTQUFRLHNCQUFTO0lBQzlCLFVBQVUsQ0FBaUI7SUFDM0IsWUFBWSxDQUFpQjtJQUM3QixVQUFVLENBQWlCO0lBQzNCLFdBQVcsQ0FBaUI7SUFFNUMsWUFBWSxLQUFnQixFQUFFLEVBQVU7UUFDdEMsS0FBSyxDQUFDLEtBQUssRUFBRSxFQUFFLENBQUMsQ0FBQztRQUVqQixzQkFBc0I7UUFDdEIsSUFBSSxDQUFDLFVBQVUsR0FBRyxJQUFJLFFBQVEsQ0FBQyxLQUFLLENBQUMsSUFBSSxFQUFFLFlBQVksRUFBRTtZQUN2RCxTQUFTLEVBQUUsaUJBQWlCO1lBQzVCLFlBQVksRUFBRSxFQUFFLElBQUksRUFBRSxJQUFJLEVBQUUsSUFBSSxFQUFFLFFBQVEsQ0FBQyxhQUFhLENBQUMsTUFBTSxFQUFFLEVBQUUsWUFBWTtZQUMvRSxPQUFPLEVBQUUsRUFBRSxJQUFJLEVBQUUsSUFBSSxFQUFFLElBQUksRUFBRSxRQUFRLENBQUMsYUFBYSxDQUFDLE1BQU0sRUFBRSxFQUFRLFVBQVU7WUFDOUUsV0FBVyxFQUFFLFFBQVEsQ0FBQyxXQUFXLENBQUMsZUFBZTtZQUNqRCxVQUFVLEVBQUUsUUFBUSxDQUFDLGVBQWUsQ0FBQyxXQUFXO1lBQ2hELG1CQUFtQixFQUFFLEtBQUs7WUFDMUIsYUFBYSxFQUFFLEdBQUcsQ0FBQyxhQUFhLENBQUMsT0FBTyxFQUFFLHNDQUFzQztTQUNqRixDQUFDLENBQUM7UUFFSCxtQ0FBbUM7UUFDbkMsSUFBSSxDQUFDLFlBQVksR0FBRyxJQUFJLFFBQVEsQ0FBQyxLQUFLLENBQUMsSUFBSSxFQUFFLGNBQWMsRUFBRTtZQUMzRCxTQUFTLEVBQUUsbUJBQW1CO1lBQzlCLFlBQVksRUFBRSxFQUFFLElBQUksRUFBRSxJQUFJLEVBQUUsSUFBSSxFQUFFLFFBQVEsQ0FBQyxhQUFhLENBQUMsTUFBTSxFQUFFLEVBQUUscUJBQXFCO1lBQ3hGLE9BQU8sRUFBRSxFQUFFLElBQUksRUFBRSxJQUFJLEVBQUUsSUFBSSxFQUFFLFFBQVEsQ0FBQyxhQUFhLENBQUMsTUFBTSxFQUFFLEVBQVEsb0JBQW9CO1lBQ3hGLFdBQVcsRUFBRSxRQUFRLENBQUMsV0FBVyxDQUFDLGVBQWU7WUFDakQsVUFBVSxFQUFFLFFBQVEsQ0FBQyxlQUFlLENBQUMsV0FBVztZQUNoRCxtQkFBbUIsRUFBRSxLQUFLO1lBQzFCLG1CQUFtQixFQUFFLFlBQVksRUFBRSxjQUFjO1lBQ2pELGFBQWEsRUFBRSxHQUFHLENBQUMsYUFBYSxDQUFDLE9BQU87U0FDekMsQ0FBQyxDQUFDO1FBRUgsc0JBQXNCO1FBQ3RCLElBQUksQ0FBQyxVQUFVLEdBQUcsSUFBSSxRQUFRLENBQUMsS0FBSyxDQUFDLElBQUksRUFBRSxZQUFZLEVBQUU7WUFDdkQsU0FBUyxFQUFFLGlCQUFpQjtZQUM1QixZQUFZLEVBQUUsRUFBRSxJQUFJLEVBQUUsSUFBSSxFQUFFLElBQUksRUFBRSxRQUFRLENBQUMsYUFBYSxDQUFDLE1BQU0sRUFBRSxFQUFFLFlBQVk7WUFDL0UsT0FBTyxFQUFFLEVBQUUsSUFBSSxFQUFFLElBQUksRUFBRSxJQUFJLEVBQUUsUUFBUSxDQUFDLGFBQWEsQ0FBQyxNQUFNLEVBQUUsRUFBUSwwQkFBMEI7WUFDOUYsV0FBVyxFQUFFLFFBQVEsQ0FBQyxXQUFXLENBQUMsZUFBZTtZQUNqRCxVQUFVLEVBQUUsUUFBUSxDQUFDLGVBQWUsQ0FBQyxXQUFXO1lBQ2hELG1CQUFtQixFQUFFLEtBQUs7WUFDMUIsYUFBYSxFQUFFLEdBQUcsQ0FBQyxhQUFhLENBQUMsT0FBTztTQUN6QyxDQUFDLENBQUM7UUFFSCxtQ0FBbUM7UUFDbkMsSUFBSSxDQUFDLFdBQVcsR0FBRyxJQUFJLFFBQVEsQ0FBQyxLQUFLLENBQUMsSUFBSSxFQUFFLGFBQWEsRUFBRTtZQUN6RCxTQUFTLEVBQUUsa0JBQWtCO1lBQzdCLFlBQVksRUFBRSxFQUFFLElBQUksRUFBRSxJQUFJLEVBQUUsSUFBSSxFQUFFLFFBQVEsQ0FBQyxhQUFhLENBQUMsTUFBTSxFQUFFLEVBQUUsWUFBWTtZQUMvRSxPQUFPLEVBQUUsRUFBRSxJQUFJLEVBQUUsSUFBSSxFQUFFLElBQUksRUFBRSxRQUFRLENBQUMsYUFBYSxDQUFDLE1BQU0sRUFBRSxFQUFRLDJCQUEyQjtZQUMvRixXQUFXLEVBQUUsUUFBUSxDQUFDLFdBQVcsQ0FBQyxlQUFlO1lBQ2pELFVBQVUsRUFBRSxRQUFRLENBQUMsZUFBZSxDQUFDLFdBQVc7WUFDaEQsbUJBQW1CLEVBQUUsS0FBSztZQUMxQixhQUFhLEVBQUUsR0FBRyxDQUFDLGFBQWEsQ0FBQyxPQUFPO1NBQ3pDLENBQUMsQ0FBQztJQUNMLENBQUM7Q0FDRjtBQXRERCw4Q0FzREMiLCJzb3VyY2VzQ29udGVudCI6WyIvKipcbiAqIE1lbWJlciAzIChEZW9uKSDigJQgRHluYW1vREIgdGFibGVzIGNvbnN0cnVjdCBmb3IgQWVyb0d1YXJkIHYyLlxuICogXG4gKiBUYWJsZXNcbiAqIC0tLS0tLVxuICogLSBSb29tczogVXNlciByb29tIHByb2ZpbGVzIHdpdGggbm90aWZpY2F0aW9uIHByZWZlcmVuY2VzXG4gKiAtIE91dGRvb3I6IENhY2hlZCB3ZWF0aGVyIGZvcmVjYXN0cyB3aXRoIFRUTCAoMjUtaG91ciBleHBpcnkpXG4gKiAtIFBsYW5zOiBHZW5lcmF0ZWQgd2luZG93IG9wZW5pbmcgcGxhbnMgKHNvcnRlZCBieSBnZW5lcmF0aW9uIHRpbWUpXG4gKiAtIEV2ZW50czogQXBwZW5kLW9ubHkgYXVkaXQgbG9nIGZvciB1c2VyIGZlZWRiYWNrIGFuZCBub3RpZmljYXRpb25zXG4gKiBcbiAqIENvc3QgU2FmZXR5XG4gKiAtLS0tLS0tLS0tLVxuICogLSBPbi1kZW1hbmQgYmlsbGluZyAobm8gcHJvdmlzaW9uZWQgY2FwYWNpdHkpXG4gKiAtIEFXUy1tYW5hZ2VkIGVuY3J5cHRpb24gKG5vIEtNUyBDTUsgY29zdClcbiAqIC0gTm8gcG9pbnQtaW4tdGltZSByZWNvdmVyeVxuICogLSBObyBhdXRvbWF0ZWQgYmFja3Vwc1xuICogLSBObyBnbG9iYWwgdGFibGVzXG4gKi9cblxuaW1wb3J0ICogYXMgY2RrIGZyb20gJ2F3cy1jZGstbGliJztcbmltcG9ydCAqIGFzIGR5bmFtb2RiIGZyb20gJ2F3cy1jZGstbGliL2F3cy1keW5hbW9kYic7XG5pbXBvcnQgeyBDb25zdHJ1Y3QgfSBmcm9tICdjb25zdHJ1Y3RzJztcblxuZXhwb3J0IGNsYXNzIERhdGFiYXNlQ29uc3RydWN0IGV4dGVuZHMgQ29uc3RydWN0IHtcbiAgcHVibGljIHJlYWRvbmx5IHJvb21zVGFibGU6IGR5bmFtb2RiLlRhYmxlO1xuICBwdWJsaWMgcmVhZG9ubHkgb3V0ZG9vclRhYmxlOiBkeW5hbW9kYi5UYWJsZTtcbiAgcHVibGljIHJlYWRvbmx5IHBsYW5zVGFibGU6IGR5bmFtb2RiLlRhYmxlO1xuICBwdWJsaWMgcmVhZG9ubHkgZXZlbnRzVGFibGU6IGR5bmFtb2RiLlRhYmxlO1xuXG4gIGNvbnN0cnVjdG9yKHNjb3BlOiBDb25zdHJ1Y3QsIGlkOiBzdHJpbmcpIHtcbiAgICBzdXBlcihzY29wZSwgaWQpO1xuXG4gICAgLy8gLS0tIFJvb21zIFRhYmxlIC0tLVxuICAgIHRoaXMucm9vbXNUYWJsZSA9IG5ldyBkeW5hbW9kYi5UYWJsZSh0aGlzLCAnUm9vbXNUYWJsZScsIHtcbiAgICAgIHRhYmxlTmFtZTogJ2Flcm9ndWFyZC1yb29tcycsXG4gICAgICBwYXJ0aXRpb25LZXk6IHsgbmFtZTogJ1BLJywgdHlwZTogZHluYW1vZGIuQXR0cmlidXRlVHlwZS5TVFJJTkcgfSwgLy8gUk9PTSM8aWQ+XG4gICAgICBzb3J0S2V5OiB7IG5hbWU6ICdTSycsIHR5cGU6IGR5bmFtb2RiLkF0dHJpYnV0ZVR5cGUuU1RSSU5HIH0sICAgICAgIC8vIFBST0ZJTEVcbiAgICAgIGJpbGxpbmdNb2RlOiBkeW5hbW9kYi5CaWxsaW5nTW9kZS5QQVlfUEVSX1JFUVVFU1QsXG4gICAgICBlbmNyeXB0aW9uOiBkeW5hbW9kYi5UYWJsZUVuY3J5cHRpb24uQVdTX01BTkFHRUQsXG4gICAgICBwb2ludEluVGltZVJlY292ZXJ5OiBmYWxzZSxcbiAgICAgIHJlbW92YWxQb2xpY3k6IGNkay5SZW1vdmFsUG9saWN5LkRFU1RST1ksIC8vIERldiBlbnZpcm9ubWVudCDigJQgZGF0YSBub3QgY3JpdGljYWxcbiAgICB9KTtcblxuICAgIC8vIC0tLSBPdXRkb29yIFRhYmxlICh3aXRoIFRUTCkgLS0tXG4gICAgdGhpcy5vdXRkb29yVGFibGUgPSBuZXcgZHluYW1vZGIuVGFibGUodGhpcywgJ091dGRvb3JUYWJsZScsIHtcbiAgICAgIHRhYmxlTmFtZTogJ2Flcm9ndWFyZC1vdXRkb29yJyxcbiAgICAgIHBhcnRpdGlvbktleTogeyBuYW1lOiAnUEsnLCB0eXBlOiBkeW5hbW9kYi5BdHRyaWJ1dGVUeXBlLlNUUklORyB9LCAvLyBDRUxMIzxsYXRfbG9uX2tleT5cbiAgICAgIHNvcnRLZXk6IHsgbmFtZTogJ1NLJywgdHlwZTogZHluYW1vZGIuQXR0cmlidXRlVHlwZS5TVFJJTkcgfSwgICAgICAgLy8gVkFMSUQjPHRpbWVzdGFtcD5cbiAgICAgIGJpbGxpbmdNb2RlOiBkeW5hbW9kYi5CaWxsaW5nTW9kZS5QQVlfUEVSX1JFUVVFU1QsXG4gICAgICBlbmNyeXB0aW9uOiBkeW5hbW9kYi5UYWJsZUVuY3J5cHRpb24uQVdTX01BTkFHRUQsXG4gICAgICBwb2ludEluVGltZVJlY292ZXJ5OiBmYWxzZSxcbiAgICAgIHRpbWVUb0xpdmVBdHRyaWJ1dGU6ICdleHBpcmVzX2F0JywgLy8gMjUtaG91ciBUVExcbiAgICAgIHJlbW92YWxQb2xpY3k6IGNkay5SZW1vdmFsUG9saWN5LkRFU1RST1ksXG4gICAgfSk7XG5cbiAgICAvLyAtLS0gUGxhbnMgVGFibGUgLS0tXG4gICAgdGhpcy5wbGFuc1RhYmxlID0gbmV3IGR5bmFtb2RiLlRhYmxlKHRoaXMsICdQbGFuc1RhYmxlJywge1xuICAgICAgdGFibGVOYW1lOiAnYWVyb2d1YXJkLXBsYW5zJyxcbiAgICAgIHBhcnRpdGlvbktleTogeyBuYW1lOiAnUEsnLCB0eXBlOiBkeW5hbW9kYi5BdHRyaWJ1dGVUeXBlLlNUUklORyB9LCAvLyBST09NIzxpZD5cbiAgICAgIHNvcnRLZXk6IHsgbmFtZTogJ1NLJywgdHlwZTogZHluYW1vZGIuQXR0cmlidXRlVHlwZS5TVFJJTkcgfSwgICAgICAgLy8gUExBTiM8dGltZXN0YW1wPiM8dXVpZD5cbiAgICAgIGJpbGxpbmdNb2RlOiBkeW5hbW9kYi5CaWxsaW5nTW9kZS5QQVlfUEVSX1JFUVVFU1QsXG4gICAgICBlbmNyeXB0aW9uOiBkeW5hbW9kYi5UYWJsZUVuY3J5cHRpb24uQVdTX01BTkFHRUQsXG4gICAgICBwb2ludEluVGltZVJlY292ZXJ5OiBmYWxzZSxcbiAgICAgIHJlbW92YWxQb2xpY3k6IGNkay5SZW1vdmFsUG9saWN5LkRFU1RST1ksXG4gICAgfSk7XG5cbiAgICAvLyAtLS0gRXZlbnRzIFRhYmxlIChBdWRpdCBMb2cpIC0tLVxuICAgIHRoaXMuZXZlbnRzVGFibGUgPSBuZXcgZHluYW1vZGIuVGFibGUodGhpcywgJ0V2ZW50c1RhYmxlJywge1xuICAgICAgdGFibGVOYW1lOiAnYWVyb2d1YXJkLWV2ZW50cycsXG4gICAgICBwYXJ0aXRpb25LZXk6IHsgbmFtZTogJ1BLJywgdHlwZTogZHluYW1vZGIuQXR0cmlidXRlVHlwZS5TVFJJTkcgfSwgLy8gUk9PTSM8aWQ+XG4gICAgICBzb3J0S2V5OiB7IG5hbWU6ICdTSycsIHR5cGU6IGR5bmFtb2RiLkF0dHJpYnV0ZVR5cGUuU1RSSU5HIH0sICAgICAgIC8vIEVWRU5UIzx0aW1lc3RhbXA+Izx1dWlkPlxuICAgICAgYmlsbGluZ01vZGU6IGR5bmFtb2RiLkJpbGxpbmdNb2RlLlBBWV9QRVJfUkVRVUVTVCxcbiAgICAgIGVuY3J5cHRpb246IGR5bmFtb2RiLlRhYmxlRW5jcnlwdGlvbi5BV1NfTUFOQUdFRCxcbiAgICAgIHBvaW50SW5UaW1lUmVjb3Zlcnk6IGZhbHNlLFxuICAgICAgcmVtb3ZhbFBvbGljeTogY2RrLlJlbW92YWxQb2xpY3kuREVTVFJPWSxcbiAgICB9KTtcbiAgfVxufVxuIl19