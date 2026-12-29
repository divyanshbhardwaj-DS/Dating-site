import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';

const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 1, maxlength: 60 },
    username: {
      type: String,
      trim: true,
      lowercase: true,
      unique: true,
      sparse: true,
      minlength: 3,
      maxlength: 24,
    },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    profileImageId: { type: Schema.Types.ObjectId, ref: 'Media', default: null },
    coverImageId: { type: Schema.Types.ObjectId, ref: 'Media', default: null },
    avatarUrl: { type: String, default: null },
    bio: { type: String, default: '', maxlength: 150 },
    location: { type: String, default: '', maxlength: 80 },
    website: { type: String, default: null, maxlength: 2048 },
    dateOfBirth: { type: Date, default: null },
    showGender: { type: Boolean, default: true },
    showAge: { type: Boolean, default: false },
    verified: { type: Boolean, default: false },
    gender: {
      type: String,
      enum: ['male', 'female', 'other', null],
      default: null,
    },
    /** Admin accounts can manage UPI payment configuration and verify payments. */
    role: { type: String, enum: ['user', 'admin'], default: 'user' },
    onboarded: { type: Boolean, default: false },
    lastLoginAt: { type: Date, default: null },
    /** Incremented to revoke every existing JWT for this account. */
    tokenVersion: { type: Number, default: 0, min: 0 },
    /** Moderation state enforced by auth, sockets, discovery and messaging. */
    accountStatus: { type: String, enum: ['active', 'suspended', 'banned'], default: 'active' },
    statusReason: { type: String, default: null, maxlength: 500 },
    statusChangedAt: { type: Date, default: null },
    statusChangedBy: { type: String, default: null, maxlength: 128 },
    suspendedUntil: { type: Date, default: null },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

userSchema.index({ createdAt: -1 });
userSchema.index({ onboarded: 1, createdAt: -1 });

export type User = InferSchemaType<typeof userSchema>;
export type UserDocument = HydratedDocument<User>;

export const UserModel = model('User', userSchema);
