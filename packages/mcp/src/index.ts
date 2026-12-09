#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { crearServidor } from "./server.js";

const servidor = crearServidor();
await servidor.connect(new StdioServerTransport());
