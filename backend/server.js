// server.js
const express = require('express');
const bodyParser = require('body-parser');
const crypto = require('crypto');
const cors = require('cors');
const fs = require('fs-extra');
const path = require('path');
const mongoose = require('mongoose');
require('dotenv').config();

const Transaction = require('./models/Transaction');

const app = express();
app.use(bodyParser.json());
app.use(cors());
mongoose.connect(process.env.MONGO_URI)
.then(() => console.log("MongoDB Connected"))
.catch((err) => console.log(err));

// ---- DATA FILE SETUP ----
const DATA_DIR = path.join(__dirname, 'data');
const CERTS_FILE = path.join(DATA_DIR, 'certs.json');
const CHAIN_FILE = path.join(DATA_DIR, 'blockchain.json');

fs.ensureDirSync(DATA_DIR);
if(!fs.pathExistsSync(CERTS_FILE)) fs.writeJsonSync(CERTS_FILE, []);
if(!fs.pathExistsSync(CHAIN_FILE)) fs.writeJsonSync(CHAIN_FILE, []);

// ---- UTILS ----
function sha256(obj){
  const j = JSON.stringify(obj);
  return crypto.createHash('sha256').update(j).digest('hex');
}

function addBlock(hash){
  const chain = fs.readJsonSync(CHAIN_FILE);
  const prev = chain.length ? chain[chain.length-1].ownHash : null;
  const block = {
    index: chain.length + 1,
    timestamp: new Date().toISOString(),
    certificateHash: hash,
    previousHash: prev,
    ownHash: crypto.createHash('sha256')
      .update((chain.length+1)+hash+(new Date().toISOString()))
      .digest('hex')
  };
  chain.push(block);
  fs.writeJsonSync(CHAIN_FILE, chain, {spaces:2});
  return block;
}

// ======================================================
//                🔐 SIMPLE LOGIN SYSTEM
// ======================================================
const ADMIN_USERNAME = "admin";
const ADMIN_PASSWORD = "1234";
const ADMIN_TOKEN = "admin-token-001"; // simple token for midterm

// ----- LOGIN ENDPOINT -----
app.post('/api/login', (req, res) => {
  const { username, password } = req.body;

  if(username === ADMIN_USERNAME && password === ADMIN_PASSWORD){
    return res.json({ success: true, token: ADMIN_TOKEN });
  }

  return res.status(401).json({ success: false, error: "Invalid credentials" });
});

// ----- MIDDLEWARE -----
function requireAdmin(req, res, next){
  const token = req.headers['x-auth'];
  if(token === ADMIN_TOKEN) return next();
  return res.status(401).json({ success:false, error:"Unauthorized" });
}

// ======================================================
//                PROTECTED ISSUE ENDPOINT
// ======================================================
app.post('/api/issue', requireAdmin, async (req,res)=>{
  const { holder, type, issueDate, issuer, description } = req.body;

  if(!holder || !type || !issueDate)
    return res.status(400).json({error:'holder,type,issueDate required'});

  const cert = { 
    holder, 
    type, 
    issueDate, 
    issuer: issuer||'Unknown', 
    description: description||'', 
    createdAt: new Date().toISOString() 
  };

  const certHash = sha256(cert);

  const certs = fs.readJsonSync(CERTS_FILE);
  const id = certs.length + 1;

  const rec = { id, ...cert, certHash };
  certs.unshift(rec);
  fs.writeJsonSync(CERTS_FILE, certs, {spaces:2});

  const block = addBlock(certHash);

  const txLog = new Transaction({

  holder,
  issuer,
  certHash,
  blockchainHash: block.ownHash,
  action: "ISSUE"

});

try {
  await txLog.save();
  console.log("Transaction Saved to MongoDB");
} catch (err) {
  console.error("MongoDB Save Error:", err);
}

  res.json({ success:true, id, certHash, block });
});

// ======================================================
//                PUBLIC ENDPOINTS
// ======================================================
app.get('/api/certs', (req,res)=>{
  const certs = fs.readJsonSync(CERTS_FILE);
  res.json(certs);
});

app.get('/api/chain', (req,res)=>{
  const chain = fs.readJsonSync(CHAIN_FILE);
  res.json(chain);
});

app.post('/api/verify', (req,res)=>{
  const { hash } = req.body;
  if(!hash) return res.status(400).json({error:'hash required'});

  const chain = fs.readJsonSync(CHAIN_FILE);
  const found = chain.find(b => b.certificateHash === hash);

  if(found) return res.json({valid:true, block: found});
  return res.json({valid:false});
});
app.get('/api/transactions', async (req, res) => {

  try {

    const logs = await Transaction.find().sort({ timestamp: -1 });

    res.json(logs);

  } catch (err) {

    res.status(500).json({
      error: "Failed to fetch transactions"
    });

  }

});
// ======================================================
app.post("/api/logVerify", async (req, res) => {

  try {

    const tx = new Transaction({
      certHash: req.body.certHash,
      action: "VERIFY"
    });

    await tx.save();

    console.log("VERIFY Saved");

    res.json({ success: true });

  } catch (err) {

    console.error(err);

    res.status(500).json({ success: false });

  }

});

app.post("/api/logRevoke", async (req, res) => {

  try {

    const tx = new Transaction({
      certHash: req.body.certHash,
      action: "REVOKE"
    });

    await tx.save();

    console.log("REVOKE Saved");

    res.json({ success: true });

  } catch (err) {

    console.error(err);

    res.status(500).json({ success: false });

  }

});
app.post("/api/logReplace", async (req, res) => {

  try {

    const tx = new Transaction({

      certHash: req.body.oldHash,

      blockchainHash: req.body.newHash,

      action: "REPLACE"

    });

    await tx.save();

    console.log("REPLACE Saved");

    res.json({ success: true });

  } catch (err) {

    console.error(err);

    res.status(500).json({ success: false });

  }

});
const PORT = 4000;
app.post("/api/saveTx", async (req, res) => {

  try {

    const tx = new Transaction({
      holder: req.body.holder,
      issuer: req.body.issuer,
      certHash: req.body.certHash,
      action: req.body.action
    });

    await tx.save();

    console.log("Transaction Saved To MongoDB");

    res.json({
      success: true
    });

  } catch (err) {

    console.error("Mongo Save Error:", err);

    res.status(500).json({
      success: false
    });
  }

});
app.listen(PORT, ()=> console.log(`Backend running at http://localhost:${PORT}`));

