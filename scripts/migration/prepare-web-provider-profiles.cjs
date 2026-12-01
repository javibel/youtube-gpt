'use strict';
// Always dry-run: consumes a configuration export or the checked-in release.
// Emits candidate + exact rollback. Installation uses the administrative preview.
const {prepareWebProviderProfiles}=require('../../lib/ai/web-provider-profiles.cjs');
function main(args){
 if(args.length>2||args.length&&args[0]!=='--input')throw Error('Usage: node scripts/migration/prepare-web-provider-profiles.cjs [--input configuration.json]');
 const current=args.length?JSON.parse(require('node:fs').readFileSync(args[1],'utf8')):require('../../lib/ai/ytubviral-native-release.json').configuration;
 const plan=prepareWebProviderProfiles(current,{revision:current.revision+'-web-profiles'});
 console.log(JSON.stringify({dryRun:true,databaseWrites:false,activation:false,...plan},null,2));
}
module.exports={prepareWebProviderProfiles};
if(require.main===module)main(process.argv.slice(2));
