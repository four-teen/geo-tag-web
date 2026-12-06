require("dotenv").config();

process.env.PORT = process.env.PORT || "3122";
if (process.argv[2] !== "start" && process.argv[2] !== "dev") {
  process.argv.splice(2, 0, "dev");
}

require("next/dist/bin/next");
