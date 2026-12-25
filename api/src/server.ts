import { app } from "./app.js";
import { config } from "./config.js";

app.listen(config.PORT, (err) => {
  if (err) throw err;
  console.log(`API listening on port ${config.PORT}`);
});
