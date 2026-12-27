import mongoose from 'mongoose';

/** 400: what was sent can't be stored, however often it is sent. 500: the database didn't manage it, so it is worth trying again. */
export const statusFor = (error: unknown) =>
  error instanceof mongoose.Error.ValidationError || error instanceof mongoose.Error.CastError || error instanceof SyntaxError ? 400 : 500;
