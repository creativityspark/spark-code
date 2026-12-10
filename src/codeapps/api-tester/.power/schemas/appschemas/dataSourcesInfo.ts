/*!
 * Copyright (C) Microsoft Corporation. All rights reserved.
 * This file is auto-generated. Do not modify it manually.
 * Changes to this file may be overwritten.
 */

export const dataSourcesInfo = {
  "csp_dataverse_publishwebresource": {
    "tableId": "",
    "version": "",
    "primaryKey": "",
    "dataSourceType": "Dataverse",
    "apis": {
      "csp_Dataverse_PublishWebResource": {
        "path": "/api/data/v9.2/csp_Dataverse_PublishWebResource",
        "method": "POST",
        "parameters": [
          {
            "name": "WebResourceName",
            "in": "body",
            "required": true,
            "type": "string"
          }
        ],
        "responseInfo": {
          "204": {
            "type": "void"
          }
        }
      }
    }
  },
  "csp_dataverse_runfetchxmljson": {
    "tableId": "",
    "version": "",
    "primaryKey": "",
    "dataSourceType": "Dataverse",
    "apis": {
      "csp_Dataverse_RunFetchXmlJson": {
        "path": "/api/data/v9.2/csp_Dataverse_RunFetchXmlJson",
        "method": "POST",
        "parameters": [
          {
            "name": "FetchXml",
            "in": "body",
            "required": true,
            "type": "string"
          }
        ],
        "responseInfo": {
          "200": {
            "type": "object"
          }
        }
      }
    }
  },
  "csp_other_runcsharp": {
    "tableId": "",
    "version": "",
    "primaryKey": "",
    "dataSourceType": "Dataverse",
    "apis": {
      "csp_Other_RunCSharp": {
        "path": "/api/data/v9.2/csp_Other_RunCSharp",
        "method": "POST",
        "parameters": [
          {
            "name": "Code",
            "in": "body",
            "required": true,
            "type": "string"
          },
          {
            "name": "InputParameters",
            "in": "body",
            "required": false,
            "type": "string"
          },
          {
            "name": "ReferencedAssemblies",
            "in": "body",
            "required": false,
            "type": "string"
          },
          {
            "name": "UsingStatements",
            "in": "body",
            "required": false,
            "type": "string"
          },
          {
            "name": "Types",
            "in": "body",
            "required": false,
            "type": "string"
          },
          {
            "name": "InputTypeName",
            "in": "body",
            "required": false,
            "type": "string"
          },
          {
            "name": "OutputTypeName",
            "in": "body",
            "required": false,
            "type": "string"
          }
        ],
        "responseInfo": {
          "200": {
            "type": "object"
          }
        }
      }
    }
  },
  "csp_templates_renderdataversetemplate": {
    "tableId": "",
    "version": "",
    "primaryKey": "",
    "dataSourceType": "Dataverse",
    "apis": {
      "csp_Templates_RenderDataverseTemplate": {
        "path": "/api/data/v9.2/csp_Templates_RenderDataverseTemplate",
        "method": "POST",
        "parameters": [
          {
            "name": "Template",
            "in": "body",
            "required": true,
            "type": "string"
          },
          {
            "name": "AdditionalContext",
            "in": "body",
            "required": false,
            "type": "string"
          },
          {
            "name": "RecordId",
            "in": "body",
            "required": false,
            "type": "string"
          },
          {
            "name": "RecordType",
            "in": "body",
            "required": false,
            "type": "string"
          }
        ],
        "responseInfo": {
          "200": {
            "type": "object"
          }
        }
      }
    }
  },
  "csp_templates_rendertemplate": {
    "tableId": "",
    "version": "",
    "primaryKey": "",
    "dataSourceType": "Dataverse",
    "apis": {
      "csp_Templates_RenderTemplate": {
        "path": "/api/data/v9.2/csp_Templates_RenderTemplate",
        "method": "POST",
        "parameters": [
          {
            "name": "Template",
            "in": "body",
            "required": true,
            "type": "string"
          },
          {
            "name": "Context",
            "in": "body",
            "required": true,
            "type": "string"
          }
        ],
        "responseInfo": {
          "200": {
            "type": "object"
          }
        }
      }
    }
  },
  "csp_templates_renderwebresourcetemplate": {
    "tableId": "",
    "version": "",
    "primaryKey": "",
    "dataSourceType": "Dataverse",
    "apis": {
      "csp_Templates_RenderWebResourceTemplate": {
        "path": "/api/data/v9.2/csp_Templates_RenderWebResourceTemplate",
        "method": "POST",
        "parameters": [
          {
            "name": "WebResourceName",
            "in": "body",
            "required": true,
            "type": "string"
          },
          {
            "name": "RecordId",
            "in": "body",
            "required": false,
            "type": "string"
          },
          {
            "name": "RecordType",
            "in": "body",
            "required": false,
            "type": "string"
          },
          {
            "name": "AdditionalContext",
            "in": "body",
            "required": false,
            "type": "string"
          }
        ],
        "responseInfo": {
          "200": {
            "type": "object"
          }
        }
      }
    }
  },
  "retrievemetadatachanges": {
    "tableId": "",
    "version": "",
    "primaryKey": "",
    "dataSourceType": "Dataverse",
    "apis": {
      "RetrieveMetadataChanges": {
        "path": "/api/data/v9.2/RetrieveMetadataChanges",
        "method": "GET",
        "parameters": [
          {
            "name": "Query",
            "in": "query",
            "required": false,
            "type": "object"
          },
          {
            "name": "DeletedMetadataFilters",
            "in": "query",
            "required": false,
            "type": "object"
          },
          {
            "name": "ClientVersionStamp",
            "in": "query",
            "required": false,
            "type": "string"
          },
          {
            "name": "AppModuleId",
            "in": "query",
            "required": false,
            "type": "string",
            "format": "guid"
          },
          {
            "name": "RetrieveAllSettings",
            "in": "query",
            "required": false,
            "type": "boolean"
          }
        ],
        "responseInfo": {
          "200": {
            "type": "object"
          }
        }
      }
    }
  },
  "webresourceset": {
    "tableId": "",
    "version": "",
    "primaryKey": "webresourceid",
    "dataSourceType": "Dataverse",
    "apis": {}
  }
};
