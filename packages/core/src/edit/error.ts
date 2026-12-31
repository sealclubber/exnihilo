/** Raised for an edit that cannot be applied. Names the field or entity at fault. */
export class EditError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EditError';
  }
}
