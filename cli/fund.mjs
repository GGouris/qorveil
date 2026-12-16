import core from './core.cjs';
import {fundVault as fund} from '../wallet/fund.mjs';
export const fundVault=(session,rpc,ui)=>fund(session,rpc,ui,core);
