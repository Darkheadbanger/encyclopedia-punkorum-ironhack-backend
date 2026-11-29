// The HTTP success codes this project sends explicitly, by name:
// write httpSuccess.Created instead of 201.

export interface HttpSuccessInterface {
  Created: 201;
  NoContent: 204;
}

export const httpSuccess: HttpSuccessInterface = {
  Created: 201,
  NoContent: 204,
};
