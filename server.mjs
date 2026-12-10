// Keep adapter-node's server, graceful shutdown and environment handling; add a
// whole-body deadline at the HTTP boundary before application buffering.
import { server } from './build/index.js';
import { limitRequestBodyTime } from './body-timeout.mjs';

server.server.on('request', (req, res) => limitRequestBodyTime(req, res));
