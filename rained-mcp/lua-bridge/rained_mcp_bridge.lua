--[[
  rained_mcp_bridge.lua — Non-invasive Live Editor Bridge for rained-mcp / rained-cli
  Compatible with Rained v2.5.1 (Lua API v4.4.x).

  INSTALLATION (never modify Rained source!):
    Copy this file into your Rained binary's autoload scripts directory, e.g.:
      <rained-install-dir>/scripts/autoload/rained_mcp_bridge.lua
    Restart Rained (or reload scripts). The bridge polls a local file queue directory:
      os.getenv("RAINED_BRIDGE_DIR") or (<TEMP>/rained-mcp-bridge)
]]

if rained.isBatchMode() then return end

local SEP = (os.getname and os.getname() == "windows") and "\\" or "/"

local function getBridgeDir()
    local envDir = os.getenv("RAINED_BRIDGE_DIR")
    if envDir and #envDir > 0 then return envDir end
    local tmp = os.getenv("TEMP") or os.getenv("TMP") or os.getenv("TMPDIR") or "/tmp"
    return tmp .. SEP .. "rained-mcp-bridge"
end

local BRIDGE_DIR = getBridgeDir()
local REQ_DIR = BRIDGE_DIR .. SEP .. "requests"
local RES_DIR = BRIDGE_DIR .. SEP .. "responses"
local STATUS_PATH = BRIDGE_DIR .. SEP .. "status.json"

pcall(os.mkdir, BRIDGE_DIR)
pcall(os.mkdir, REQ_DIR)
pcall(os.mkdir, RES_DIR)

-------------------------------------------------------------------------------
-- Minimal self-contained JSON encoder / decoder (Lua 5.4)
-------------------------------------------------------------------------------
local json = {}

local function escapeStr(s)
    return s:gsub('[%z\1-\31\\"]', function(c)
        if c == '"' then return '\\"'
        elseif c == '\\' then return '\\\\'
        elseif c == '\n' then return '\\n'
        elseif c == '\r' then return '\\r'
        elseif c == '\t' then return '\\t'
        else return string.format("\\u%04x", string.byte(c)) end
    end)
end

local function isArray(t)
    local n = 0
    for k, _ in pairs(t) do
        if type(k) ~= "number" or k < 1 or math.floor(k) ~= k then return false end
        if k > n then n = k end
    end
    return n == #t
end

function json.encode(v)
    local tv = type(v)
    if v == nil then return "null"
    elseif tv == "boolean" then return v and "true" or "false"
    elseif tv == "number" then
        if v ~= v or v == math.huge or v == -math.huge then return "null" end
        return tostring(v)
    elseif tv == "string" then
        return '"' .. escapeStr(v) .. '"'
    elseif tv == "table" then
        if isArray(v) then
            local parts = {}
            for i = 1, #v do parts[i] = json.encode(v[i]) end
            return "[" .. table.concat(parts, ",") .. "]"
        else
            local parts = {}
            for k, val in pairs(v) do
                parts[#parts + 1] = '"' .. escapeStr(tostring(k)) .. '":' .. json.encode(val)
            end
            return "{" .. table.concat(parts, ",") .. "}"
        end
    end
    return "null"
end

function json.decode(str)
    local pos = 1
    local len = #str

    local function skipWs()
        while pos <= len do
            local b = str:byte(pos)
            if b == 32 or b == 9 or b == 10 or b == 13 then pos = pos + 1 else break end
        end
    end

    local parseValue

    local function parseString()
        pos = pos + 1 -- skip "
        local out = {}
        while pos <= len do
            local ch = str:sub(pos, pos)
            if ch == '"' then
                pos = pos + 1
                return table.concat(out)
            elseif ch == '\\' then
                local esc = str:sub(pos + 1, pos + 1)
                if esc == '"' or esc == '\\' or esc == '/' then out[#out + 1] = esc; pos = pos + 2
                elseif esc == 'n' then out[#out + 1] = '\n'; pos = pos + 2
                elseif esc == 'r' then out[#out + 1] = '\r'; pos = pos + 2
                elseif esc == 't' then out[#out + 1] = '\t'; pos = pos + 2
                elseif esc == 'b' then out[#out + 1] = '\b'; pos = pos + 2
                elseif esc == 'f' then out[#out + 1] = '\f'; pos = pos + 2
                elseif esc == 'u' then
                    local hex = str:sub(pos + 2, pos + 5)
                    local cp = tonumber(hex, 16) or 32
                    out[#out + 1] = utf8.char(cp)
                    pos = pos + 6
                else
                    out[#out + 1] = esc; pos = pos + 2
                end
            else
                out[#out + 1] = ch
                pos = pos + 1
            end
        end
        error("Unterminated JSON string")
    end

    local function parseNumber()
        local s, e = str:find("^-?%d+%.?%d*[eE]?[+-]?%d*", pos)
        if not s then error("Invalid JSON number at " .. pos) end
        pos = e + 1
        return tonumber(str:sub(s, e))
    end

    local function parseArray()
        pos = pos + 1 -- skip [
        local arr = {}
        skipWs()
        if str:sub(pos, pos) == ']' then pos = pos + 1; return arr end
        while true do
            skipWs()
            arr[#arr + 1] = parseValue()
            skipWs()
            local ch = str:sub(pos, pos)
            if ch == ',' then pos = pos + 1
            elseif ch == ']' then pos = pos + 1; return arr
            else error("Expected ',' or ']' at " .. pos) end
        end
    end

    local function parseObject()
        pos = pos + 1 -- skip {
        local obj = {}
        skipWs()
        if str:sub(pos, pos) == '}' then pos = pos + 1; return obj end
        while true do
            skipWs()
            if str:sub(pos, pos) ~= '"' then error("Expected string key at " .. pos) end
            local k = parseString()
            skipWs()
            if str:sub(pos, pos) ~= ':' then error("Expected ':' at " .. pos) end
            pos = pos + 1
            skipWs()
            obj[k] = parseValue()
            skipWs()
            local ch = str:sub(pos, pos)
            if ch == ',' then pos = pos + 1
            elseif ch == '}' then pos = pos + 1; return obj
            else error("Expected ',' or '}' at " .. pos) end
        end
    end

    parseValue = function()
        skipWs()
        local ch = str:sub(pos, pos)
        if ch == '"' then return parseString()
        elseif ch == '[' then return parseArray()
        elseif ch == '{' then return parseObject()
        elseif str:sub(pos, pos + 3) == 'true' then pos = pos + 4; return true
        elseif str:sub(pos, pos + 4) == 'false' then pos = pos + 5; return false
        elseif str:sub(pos, pos + 3) == 'null' then pos = pos + 4; return nil
        else return parseNumber() end
    end

    return parseValue()
end

-------------------------------------------------------------------------------
-- File helpers
-------------------------------------------------------------------------------
local function writeFileAtomic(targetPath, content)
    local tmpPath = targetPath .. ".tmp"
    local f, err = io.open(tmpPath, "wb")
    if not f then return false, err end
    f:write(content)
    f:close()
    os.remove(targetPath)
    local ok, renErr = os.rename(tmpPath, targetPath)
    if not ok then
        local f2 = io.open(targetPath, "wb")
        if f2 then f2:write(content); f2:close(); os.remove(tmpPath); return true end
        return false, renErr
    end
    return true
end

local function readFile(filePath)
    local f = io.open(filePath, "rb")
    if not f then return nil end
    local content = f:read("*a")
    f:close()
    return content
end

-------------------------------------------------------------------------------
-- Command handlers
-------------------------------------------------------------------------------
local function getStatusPayload()
    local major, minor, rev = rained.getApiVersion()
    local docs = {}
    local count = rained.getDocumentCount()
    for i = 1, count do
        local info = rained.getDocumentInfo(i)
        if info then
            docs[#docs + 1] = { index = i, name = info.name, filePath = info.filePath }
        end
    end

    local activeDoc = rained.getActiveDocument()
    local levelInfo = nil
    if rained.isDocumentOpen() and activeDoc ~= nil then
        levelInfo = {
            name = rained.level.name,
            filePath = rained.level.filePath,
            width = rained.level.width,
            height = rained.level.height,
            hasSunlight = rained.level.hasSunlight,
            hasWater = rained.level.hasWater,
            waterLevel = rained.level.waterLevel,
            isWaterInFront = rained.level.isWaterInFront,
            tileSeed = rained.level.tileSeed,
            cameraCount = rained.cameras.getCount(),
            effectCount = rained.effects.getCount(),
            propCount = #rained.props.getProps(),
        }
    end

    local viewInfo = nil
    if rained.view then
        viewInfo = {
            viewX = rained.view.viewX,
            viewY = rained.view.viewY,
            viewZoom = rained.view.viewZoom,
            workLayer = rained.view.workLayer,
        }
    end

    return {
        alive = true,
        timestamp = os.time(),
        rainedVersion = rained.getVersion(),
        apiVersion = string.format("%d.%d.%d", major, minor, rev),
        bridgeDir = BRIDGE_DIR,
        dataDir = rained.getDataDirectory(),
        activeDocument = activeDoc,
        documents = docs,
        level = levelInfo,
        view = viewInfo,
    }
end

local function executeCommand(cmd, args)
    args = args or {}

    if cmd == "ping" then
        return { pong = true, timestamp = os.time(), rainedVersion = rained.getVersion() }

    elseif cmd == "status" then
        return getStatusPayload()

    elseif cmd == "open_level" then
        assert(type(args.filePath) == "string" and #args.filePath > 0, "filePath is required")
        local diag = rained.openLevel(args.filePath, args.noHistory or false)
        return { opened = args.filePath, diagnostics = diag }

    elseif cmd == "new_level" then
        local w = math.floor(args.width or 72)
        local h = math.floor(args.height or 43)
        rained.newLevel(w, h, args.filePath)
        return { created = true, width = w, height = h, filePath = args.filePath }

    elseif cmd == "save_level" then
        assert(rained.isDocumentOpen(), "No active document open")
        local immediate = rained.level.save(args.path, { noOpen = args.noOpen or false, noHistory = args.noHistory or false })
        return { saved = immediate, path = args.path or rained.level.filePath }

    elseif cmd == "set_cells" then
        assert(rained.isDocumentOpen(), "No active document open")
        assert(type(args.cells) == "table", "cells array is required")
        rained.history.beginChange("cells")
        local ok, err = pcall(function()
            for _, c in ipairs(args.cells) do
                local x = math.floor(c.x)
                local y = math.floor(c.y)
                local layer = math.floor(c.layer or 1)
                if c.geo ~= nil then rained.cells.setGeo(x, y, layer, math.floor(c.geo)) end
                if c.material ~= nil then
                    if c.material == "" then rained.cells.setMaterial(x, y, layer, nil)
                    else rained.cells.setMaterial(x, y, layer, c.material) end
                end
                if type(c.setObjects) == "table" then
                    rained.cells.setObjects(x, y, layer, c.setObjects)
                end
                if type(c.addObjects) == "table" then
                    for _, objId in ipairs(c.addObjects) do
                        rained.cells.addObject(x, y, layer, math.floor(objId))
                    end
                end
                if type(c.removeObjects) == "table" then
                    for _, objId in ipairs(c.removeObjects) do
                        rained.cells.removeObject(x, y, layer, math.floor(objId))
                    end
                end
            end
        end)
        rained.history.endChange()
        if not ok then error(err) end
        return { modified = #args.cells }

    elseif cmd == "place_tile" then
        assert(rained.isDocumentOpen(), "No active document open")
        rained.history.beginChange("cells")
        local ok, err = pcall(function()
            rained.tiles.placeTile(args.tileName, math.floor(args.x), math.floor(args.y), math.floor(args.layer or 1), args.forceModifier)
        end)
        rained.history.endChange()
        if not ok then error(err) end
        return { placed = args.tileName, x = args.x, y = args.y, layer = args.layer or 1 }

    elseif cmd == "delete_tile" then
        assert(rained.isDocumentOpen(), "No active document open")
        rained.history.beginChange("cells")
        local ok, err = pcall(function()
            rained.tiles.deleteTile(math.floor(args.x), math.floor(args.y), math.floor(args.layer or 1), args.removeGeo or false)
        end)
        rained.history.endChange()
        if not ok then error(err) end
        return { deleted = true, x = args.x, y = args.y, layer = args.layer or 1 }

    elseif cmd == "add_camera" then
        assert(rained.isDocumentOpen(), "No active document open")
        rained.history.beginChange("cameras")
        local ok, err = pcall(function()
            local cam = rained.cameras.newCamera(args.x or 1, args.y or 1)
            rained.cameras.addCamera(cam)
        end)
        rained.history.endChange()
        if not ok then error(err) end
        return { cameraCount = rained.cameras.getCount() }

    elseif cmd == "set_env" then
        assert(rained.isDocumentOpen(), "No active document open")
        rained.history.beginChange("properties")
        local ok, err = pcall(function()
            if args.hasSunlight ~= nil then rained.level.hasSunlight = args.hasSunlight end
            if args.hasWater ~= nil then rained.level.hasWater = args.hasWater end
            if args.waterLevel ~= nil then rained.level.waterLevel = math.floor(args.waterLevel) end
            if args.isWaterInFront ~= nil then rained.level.isWaterInFront = args.isWaterInFront end
            if args.tileSeed ~= nil then rained.level.tileSeed = math.floor(args.tileSeed) end
        end)
        rained.history.endChange()
        if not ok then error(err) end
        return { ok = true }

    elseif cmd == "set_view" then
        assert(rained.view ~= nil, "View module unavailable")
        if args.viewX ~= nil then rained.view.viewX = args.viewX end
        if args.viewY ~= nil then rained.view.viewY = args.viewY end
        if args.viewZoom ~= nil then rained.view.viewZoom = args.viewZoom end
        if args.workLayer ~= nil then rained.view.workLayer = math.floor(args.workLayer) end
        return {
            viewX = rained.view.viewX,
            viewY = rained.view.viewY,
            viewZoom = rained.view.viewZoom,
            workLayer = rained.view.workLayer,
        }

    elseif cmd == "alert" then
        rained.alert(tostring(args.message or "MCP Bridge"))
        return { alerted = true }

    else
        error("Unknown bridge command: " .. tostring(cmd))
    end
end

-------------------------------------------------------------------------------
-- Frame polling loop via rained.onUpdate
-------------------------------------------------------------------------------
local pollAccum = 0
local heartbeatAccum = 2.0

local function processRequests()
    local files = {}
    local ok, iter = pcall(os.listfiles, REQ_DIR, "*.json")
    if not ok then return end
    for fullPath in iter do
        files[#files + 1] = fullPath
    end
    table.sort(files)

    for _, reqPath in ipairs(files) do
        local raw = readFile(reqPath)
        os.remove(reqPath)
        if raw and #raw > 0 then
            local decOk, req = pcall(json.decode, raw)
            if decOk and type(req) == "table" and req.id then
                local execOk, resOrErr = pcall(executeCommand, req.command, req.args)
                local payload = {
                    id = req.id,
                    ok = execOk,
                    result = execOk and resOrErr or nil,
                    error = execOk and nil or tostring(resOrErr),
                    timestamp = os.time(),
                }
                local resPath = RES_DIR .. SEP .. tostring(req.id) .. ".json"
                writeFileAtomic(resPath, json.encode(payload))
            end
        end
    end
end

rained.onUpdate(function(dt)
    pollAccum = pollAccum + dt
    heartbeatAccum = heartbeatAccum + dt

    if pollAccum >= 0.1 then
        pollAccum = 0
        pcall(processRequests)
    end

    if heartbeatAccum >= 2.0 then
        heartbeatAccum = 0
        pcall(function()
            writeFileAtomic(STATUS_PATH, json.encode(getStatusPayload()))
        end)
    end
end)

rained.registerCommand({
    name = "MCP Bridge: Show Status",
    requiresLevel = false,
    autoHistory = false,
    callback = function()
        rained.alert("MCP Bridge active at: " .. BRIDGE_DIR)
    end
})

print("[rained-mcp-bridge] Live IPC bridge initialized at " .. BRIDGE_DIR)
