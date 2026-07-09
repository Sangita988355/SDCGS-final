const mongoose = require("mongoose");

const transactionSchema = new mongoose.Schema({

  holder: String,
  issuer: String,
  certHash: String,
  blockchainHash: String,
  action: String,

  timestamp: {
    type: Date,
    default: Date.now
  }

});

module.exports = mongoose.model(
  "Transaction",
  transactionSchema
);