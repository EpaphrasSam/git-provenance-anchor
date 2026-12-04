source <bench>/lib.sh
rm -rf $W && mkdir -p $W/forge
rpc hardhat_reset "" >/dev/null
node -e '
const { ethers } = require("<bench>/gpa-repo/node_modules/ethers"); const fs=require("fs");
(async()=>{const a=JSON.parse(fs.readFileSync("<bench>/solc/AnchorRegistry.json"));
const p=new ethers.JsonRpcProvider("http://127.0.0.1:8545",31337);
const o=new ethers.Wallet(process.env.OWNER_KEY,p);
const c=await new ethers.ContractFactory(a.abi,a.bytecode,o).deploy(); await c.waitForDeployment();
fs.writeFileSync("<bench>/gpa-repo/deployments/benchLocal.json",JSON.stringify({contract:"AnchorRegistry",address:await c.getAddress(),network:"benchLocal",chainId:31337,blockNumber:1,vm:"evm"},null,2));
console.log("registry",await c.getAddress());})()'
git init -q --bare $W/forge/proj.git
git init -q $W/maint && cd $W/maint
gpa init --label gitnative-project | tail -1
echo "app version 1" > app.txt; git add -A; git commit -q -m "release 1"; git tag v1.0.0
echo "app version 2" > app.txt; git commit -q -am "release 2"; git tag v2.0.0
git remote add origin file://$W/forge/proj.git
git push -q origin main --tags
ANCHOR_DEPLOYER_KEY=$OWNER_KEY gpa register --network benchLocal | tail -1
ANCHOR_DEPLOYER_KEY=$OWNER_KEY gpa allowlist add $CI_ADDR --network benchLocal | tail -1
ANCHOR_DEPLOYER_KEY=$CI_KEY gpa anchor --tag v1.0.0 --network benchLocal | tail -1
ANCHOR_DEPLOYER_KEY=$CI_KEY gpa anchor --tag v2.0.0 --network benchLocal | tail -1
gpa reverify --network benchLocal
cp -r $W/forge/proj.git $W/forge-baseline
rpc evm_snapshot "" | python3 -c 'import sys,json;print(json.load(sys.stdin)["result"])' > $W/snap
