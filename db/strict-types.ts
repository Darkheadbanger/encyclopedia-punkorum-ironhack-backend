// Makes Mongoose refuse wrong types instead of converting them
// ({ name: 42 } is a 400, not the name "42"). Imported by the models.

import mongoose from "mongoose";

mongoose.Schema.Types.String.cast(false);
mongoose.Schema.Types.Number.cast(false);
mongoose.Schema.Types.Boolean.cast(false);
