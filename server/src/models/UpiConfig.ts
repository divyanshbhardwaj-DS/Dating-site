import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';

/**
 * Singleton UPI collection configuration for manual QR payments.
 *
 * Only the configured VPA, payee name and (optional) reference QR image are
 * stored here — never any admin credentials. Admin accounts are identified by
 * the User.role field / ADMIN_EMAILS environment variable, not by anything
 * stored in this document.
 */
const upiConfigSchema = new Schema(
  {
    _id: { type: String, required: true },
    vpa: { type: String, required: true, trim: true, maxlength: 256 },
    accountHolderName: { type: String, required: true, trim: true, maxlength: 100 },
    /** Optional existing account QR image (data URL) kept for admin reference. */
    qrImageDataUrl: { type: String, default: null },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

export type UpiConfig = InferSchemaType<typeof upiConfigSchema>;
export type UpiConfigDocument = HydratedDocument<UpiConfig>;

/** Document id of the single configuration record. */
export const UPI_CONFIG_ID = 'default';

export const UpiConfigModel = model('UpiConfig', upiConfigSchema);
