// The Express payload dosen't understand the data it carry, 
// so i type the payload to carry TokenPayloadInterfaces datas with the rights types.


import type { TokenPayloadInterface } from "./user.ts";

declare global {
  namespace Express {
    interface Request {
      payload?: TokenPayloadInterface;
    }
  }
}

export {};
