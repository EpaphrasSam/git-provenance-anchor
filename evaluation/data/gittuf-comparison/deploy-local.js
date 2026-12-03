const { ethers } = require('<bench>/gpa-repo/node_modules/ethers');
const fs = require('fs');
(async () => {
  const art = JSON.parse(fs.readFileSync('<bench>/solc/AnchorRegistry.json','utf8'));
  const provider = new ethers.JsonRpcProvider('http://127.0.0.1:8545', 31337);
  const owner = new ethers.Wallet('0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80', provider);
  const f = new ethers.ContractFactory(art.abi, art.bytecode, owner);
  const c = await f.deploy(); await c.waitForDeployment();
  const tx = c.deploymentTransaction(); const r = await tx.wait();
  const rec = { contract:'AnchorRegistry', address: await c.getAddress(), network:'benchLocal', chainId:31337,
    deployer: owner.address, transactionHash: tx.hash, blockNumber: r.blockNumber, gasUsed: r.gasUsed.toString(),
    solcVersion:'0.8.28 (solcjs)', optimizer:{enabled:true,runs:200}, deployedAt:new Date().toISOString(), vm:'evm' };
  fs.writeFileSync('<bench>/gpa-repo/deployments/benchLocal.json', JSON.stringify(rec,null,2));
  console.log(JSON.stringify(rec));
})();
