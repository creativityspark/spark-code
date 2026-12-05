using Fluid;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Query;
using SparkCode.Templates;
using SparkCode.TestSupport;
using System;
using System.Collections.Generic;
using System.Dynamic;
using System.Globalization;
using System.Linq;
using System.Text;
using Xunit;

namespace SparkCode.Tests.Templates
{
    public class TemplateRendererTests : IDisposable
    {
        private static string GetFirstAccountId()
        {
            var service = new Context().Service;
            var results = service.RetrieveMultiple(new FetchExpression(
                "<fetch top='1'><entity name='account'><attribute name='accountid' /><attribute name='name' /></entity></fetch>"));

            if (results.Entities.Count == 0)
            {
                throw new InvalidOperationException("No account records found in the test environment.");
            }

            return results.Entities[0].Id.ToString();
        }

        private static string GetFirstEnvironmentVariableValue()
        {
            var service = new Context().Service;
            var query = new QueryExpression("environmentvariabledefinition")
            {
                ColumnSet = new ColumnSet("schemaname", "defaultvalue"),
                TopCount = 250
            };

            var link = query.AddLink(
                "environmentvariablevalue",
                "environmentvariabledefinitionid",
                "environmentvariabledefinitionid",
                JoinOperator.LeftOuter);
            link.Columns = new ColumnSet("value");
            link.EntityAlias = "envVarValue";

            var definitions = service.RetrieveMultiple(query).Entities;

            var definitionWithValue = definitions.FirstOrDefault(entity =>
            {
                var envValue = entity.GetAttributeValue<AliasedValue>("envVarValue.value")?.Value as string;
                var defaultValue = entity.GetAttributeValue<string>("defaultvalue");
                return !string.IsNullOrWhiteSpace(envValue) || !string.IsNullOrWhiteSpace(defaultValue);
            });

            if (definitionWithValue == null)
            {
                throw new InvalidOperationException("No environment variable with a current or default value was found in the test environment.");
            }

            return definitionWithValue.GetAttributeValue<string>("schemaname");
        }

        private static string GetCanvasAppNameForIdentifierTag()
        {
            var service = new Context().Service;
            var query = new QueryExpression("canvasapp")
            {
                ColumnSet = new ColumnSet("name"),
                TopCount = 250
            };

            var appName = service.RetrieveMultiple(query)
                .Entities
                .Select(entity => entity.GetAttributeValue<string>("name"))
                .FirstOrDefault(name => !string.IsNullOrWhiteSpace(name) && !name.Contains(" "));

            if (string.IsNullOrWhiteSpace(appName))
            {
                throw new InvalidOperationException("No canvas app name without spaces was found for _appUrl tag testing.");
            }

            return appName;
        }

        private static string GetModelDrivenUniqueNameForIdentifierTag()
        {
            var service = new Context().Service;
            var query = new QueryExpression("appmodule")
            {
                ColumnSet = new ColumnSet("uniquename"),
                TopCount = 250
            };

            var uniqueName = service.RetrieveMultiple(query)
                .Entities
                .Select(entity => entity.GetAttributeValue<string>("uniquename"))
                .FirstOrDefault(name => !string.IsNullOrWhiteSpace(name) && !name.Contains(" "));

            if (string.IsNullOrWhiteSpace(uniqueName))
            {
                throw new InvalidOperationException("No model-driven app unique name without spaces was found for _appUrl tag testing.");
            }

            return uniqueName;
        }

        private readonly List<TemporaryWebResource> _temporaryWebResources = new List<TemporaryWebResource>();

        public void Dispose()
        {
            foreach (var webResource in _temporaryWebResources)
            {
                webResource.Dispose();
            }
        }

        private string GetRenderableWebResourceName(IOrganizationService service)
        {
            var webResource = TemporaryWebResource.Create(service);
            _temporaryWebResources.Add(webResource);
            return webResource.Name;
        }

        [Fact]
        public void ParseTemplate_WithInvalidLiquid_ThrowsException()
        {
            var parser = new FluidParser();

            Assert.Throws<Exception>(() => TemplateRenderer.Parse("Hello {{name", parser));
        }

        [Fact]
        public void Parse_WithWebResource_ReturnsFrontMatterBodyAndRenderedTemplate()
        {
            var service = new Context().Service;
            var webResourceName = GetRenderableWebResourceName(service);
            var additionalContext = "{\"name\":\"FromContext\"}";
            var expected = GetFrontMatter.Parse(service.GetWebResourceContent(webResourceName));
            var expectedBody = (string)expected["body"];
            var expectedRenderedTemplate = TemplateRenderer.Render(
                service,
                expectedBody,
                additionalContext: additionalContext);

            var result = TemplateRenderer.Parse(
                service,
                webResourceName,
                additionalContext: additionalContext);
            var expectedFrontMatter = (Entity)expected["frontMatter"];
            var actualFrontMatter = (Entity)result["frontMatter"];
            var actualRenderedFrontMatter = (Entity)result["renderedFrontMatter"];

            Assert.Equal(expectedBody, (string)result["body"]);
            Assert.Equal(expectedRenderedTemplate, (string)result["renderedTemplate"]);
            Assert.Equal(expectedFrontMatter.Attributes.Count, actualFrontMatter.Attributes.Count);
            Assert.Equal(expectedFrontMatter.Attributes.Count, actualRenderedFrontMatter.Attributes.Count);

            foreach (var attribute in expectedFrontMatter.Attributes)
            {
                Assert.True(actualFrontMatter.Attributes.Contains(attribute.Key));
                Assert.Equal(attribute.Value?.ToString(), actualFrontMatter[attribute.Key]?.ToString());

                Assert.True(actualRenderedFrontMatter.Attributes.Contains(attribute.Key));
                if (attribute.Value is string frontMatterString)
                {
                    var expectedRenderedValue = TemplateRenderer.Render(
                        service,
                        frontMatterString,
                        additionalContext: additionalContext);
                    Assert.Equal(expectedRenderedValue, actualRenderedFrontMatter[attribute.Key]?.ToString());
                }
                else
                {
                    Assert.Equal(attribute.Value, actualRenderedFrontMatter[attribute.Key]);
                }
            }
        }

        [Fact]
        public void Parse_WithFrontMatterLiquidPlaceholders_ReturnsRenderedFrontMatter()
        {
            var service = new Context().Service;
            var webResourceName = $"csp_/tests/template-renderer-{Guid.NewGuid():N}.html";
            var createdWebResourceId = Guid.Empty;

            try
            {
                var templateSource = string.Join("\n", new[]
                {
                    "---",
                    "title: Hello {{ name }}",
                    "priority: 5",
                    "---",
                    "Body: {{ name }}"
                });

                var webResource = new Entity("webresource")
                {
                    ["name"] = webResourceName,
                    ["displayname"] = webResourceName,
                    ["webresourcetype"] = new OptionSetValue(1),
                    ["content"] = Convert.ToBase64String(Encoding.UTF8.GetBytes(templateSource))
                };
                createdWebResourceId = service.Create(webResource);

                var result = TemplateRenderer.Parse(
                    service,
                    webResourceName,
                    additionalContext: "{\"name\":\"FromContext\"}");

                var originalFrontMatter = (Entity)result["frontMatter"];
                var renderedFrontMatter = (Entity)result["renderedFrontMatter"];

                Assert.Equal("Hello {{ name }}", originalFrontMatter.GetAttributeValue<string>("title"));
                Assert.Equal("Hello FromContext", renderedFrontMatter.GetAttributeValue<string>("title"));
                Assert.Equal(originalFrontMatter["priority"], renderedFrontMatter["priority"]);
                Assert.Equal("Body: FromContext", (string)result["renderedTemplate"]);
            }
            finally
            {
                if (createdWebResourceId != Guid.Empty)
                {
                    service.Delete("webresource", createdWebResourceId);
                }
            }
        }

        [Fact]
        public void Parse_WithMissingWebResource_ThrowsException()
        {
            var service = new Context().Service;

            Assert.ThrowsAny<Exception>(() => TemplateRenderer.Parse(service, "missing_webresource_name_12345"));
        }

        [Fact]
        public void Render_WithJsonValues_RendersTemplate()
        {
            var template = "Hello {{ name }}";
            var jsonValues = "{\"name\":\"Cris\"}";

            var result = TemplateRenderer.Render(template, jsonValues);

            Assert.Equal("Hello Cris", result);
        }

        [Theory]
        [InlineData("Hello", "SGVsbG8=")]
        [InlineData("caf\u00e9", "Y2Fmw6k=")]
        [InlineData("", "")]
        public void Render_WithBase64Filters_EncodesAndDecodesUtf8(string text, string encoded)
        {
            var model = new ExpandoObject();
            var values = (IDictionary<string, object>)model;
            values["text"] = text;
            values["encoded"] = encoded;

            var result = TemplateRenderer.Render(
                "{{ text | base64_encode }}|{{ encoded | base64_decode }}|{{ text | base64_encode | base64_decode }}",
                model);

            Assert.Equal($"{encoded}|{text}|{text}", result);
        }

        [Fact]
        public void Render_WithBase64DecodeAndInvalidInput_ThrowsFormatException()
        {
            Assert.Throws<FormatException>(() => TemplateRenderer.Render(
                "{{ value | base64_decode }}",
                "{\"value\":\"not base64!\"}"));
        }

        [Fact]
        public void Render_WithBase64DecodeAndInvalidUtf8_UsesReplacementCharacter()
        {
            var result = TemplateRenderer.Render(
                "{{ value | base64_decode }}",
                "{\"value\":\"/w==\"}");

            Assert.Equal("\uFFFD", result);
        }

        [Fact]
        public void Render_WithDateFilter_UsesDotNetFormatString()
        {
            var result = TemplateRenderer.Render(
                "{{ started | date: 'MMMM dd, yyyy' }}",
                "{\"started\":\"2024-01-15T12:30:00Z\"}");

            Assert.Equal("January 15, 2024", result);
        }

        [Fact]
        public void Render_WithNowVariable_ReturnsCurrentDateTime()
        {
            var before = DateTime.UtcNow;
            var result = TemplateRenderer.Render(
                "{{ now }}|{{ now | date_to_iso8601 }}",
                "{}");
            var after = DateTime.UtcNow;
            var values = result.Split('|');
            var now = DateTimeOffset.ParseExact(
                values[1],
                "yyyy-MM-dd'T'HH:mm:ss'Z'",
                CultureInfo.InvariantCulture,
                DateTimeStyles.AssumeUniversal);

            Assert.False(string.IsNullOrWhiteSpace(values[0]));
            Assert.InRange(now.UtcDateTime, before.AddSeconds(-1), after.AddSeconds(1));
        }

        [Theory]
        [InlineData("date_add_days", "1.5", "yyyy-MM-dd HH:mm:ss.fff", "2024-01-17 00:30:00.000")]
        [InlineData("date_add_hours", "-2.5", "yyyy-MM-dd HH:mm:ss.fff", "2024-01-15 10:00:00.000")]
        [InlineData("date_add_minutes", "-2.5", "yyyy-MM-dd HH:mm:ss.fff", "2024-01-15 12:27:30.000")]
        [InlineData("date_add_months", "-2", "yyyy-MM-dd HH:mm:ss.fff", "2023-11-15 12:30:00.000")]
        [InlineData("date_add_seconds", "-1.25", "yyyy-MM-dd HH:mm:ss.fff", "2024-01-15 12:29:58.750")]
        [InlineData("date_add_years", "1", "yyyy-MM-dd HH:mm:ss.fff", "2025-01-15 12:30:00.000")]
        public void Render_WithDateArithmeticFilter_AppliesAmount(
            string filter,
            string amount,
            string format,
            string expected)
        {
            var template = $"{{{{ started | {filter}: {amount} | date: '{format}' }}}}";
            var result = TemplateRenderer.Render(
                template,
                "{\"started\":\"2024-01-15T12:30:00Z\"}");

            Assert.Equal(expected, result);
        }

        [Fact]
        public void Render_WithStandardDateFilters_UsesUtcStandardFormats()
        {
            var result = TemplateRenderer.Render(
                "{{ started | date_to_iso8601 }}|{{ started | date_to_rfc822 }}",
                "{\"started\":\"2018-05-07T09:20:46+02:00\"}");

            Assert.Equal(
                "2018-05-07T07:20:46Z|Mon, 07 May 2018 07:20:46 Z",
                result);
        }

        [Fact]
        public void Render_WithInvalidDateValue_ThrowsFormatException()
        {
            Assert.Throws<FormatException>(() => TemplateRenderer.Render(
                "{{ started | date_to_iso8601 }}",
                "{\"started\":\"not-a-date\"}"));
        }

        [Theory]
        [InlineData("2024-01-15T12:30:00Z", "Romance Standard Time", "2024-01-15 13:30:00 +01:00")]
        [InlineData("2024-07-15T12:30:00Z", "Romance Standard Time", "2024-07-15 14:30:00 +02:00")]
        [InlineData("2024-03-31T00:30:00Z", "Romance Standard Time", "2024-03-31 01:30:00 +01:00")]
        [InlineData("2024-03-31T01:30:00Z", "Romance Standard Time", "2024-03-31 03:30:00 +02:00")]
        [InlineData("2024-10-27T00:30:00Z", "Romance Standard Time", "2024-10-27 02:30:00 +02:00")]
        [InlineData("2024-10-27T01:30:00Z", "Romance Standard Time", "2024-10-27 02:30:00 +01:00")]
        [InlineData("2024-01-15T12:30:00Z", "GMT Standard Time", "2024-01-15 12:30:00 +00:00")]
        [InlineData("2024-07-15T12:30:00Z", "GMT Standard Time", "2024-07-15 13:30:00 +01:00")]
        [InlineData("2024-07-15T12:30:00Z", "UTC", "2024-07-15 12:30:00 +00:00")]
        public void Render_WithDateFromUtc_UsesDestinationDaylightSavingRules(
            string started,
            string timeZoneId,
            string expected)
        {
            var model = new ExpandoObject();
            var values = (IDictionary<string, object>)model;
            values["started"] = started;
            values["timeZoneId"] = timeZoneId;

            var result = TemplateRenderer.Render(
                "{{ started | date_from_utc: timeZoneId | date: 'yyyy-MM-dd HH:mm:ss zzz' }}",
                model);

            Assert.Equal(expected, result);
        }

        public static IEnumerable<object[]> DateFromUtcInputs()
        {
            var utcDate = new DateTime(2024, 1, 15, 12, 30, 0, DateTimeKind.Utc);
            yield return new object[] { utcDate };
            yield return new object[] { utcDate.ToLocalTime() };
            yield return new object[] { DateTime.SpecifyKind(utcDate, DateTimeKind.Unspecified) };
            yield return new object[] { new DateTimeOffset(2024, 1, 15, 8, 30, 0, TimeSpan.FromHours(-4)) };
            yield return new object[] { "2024-01-15T12:30:00Z" };
            yield return new object[] { "2024-01-15T08:30:00-04:00" };
            yield return new object[] { "2024-01-15T14:30:00+02:00" };
            yield return new object[] { "2024-01-15T12:30:00" };
        }

        [Theory]
        [MemberData(nameof(DateFromUtcInputs))]
        public void Render_WithDateFromUtcSupportedInputs_NormalizesInstantToUtc(object started)
        {
            var model = new ExpandoObject();
            ((IDictionary<string, object>)model)["started"] = started;

            var result = TemplateRenderer.Render(
                "{{ started | date_from_utc: 'Romance Standard Time' | date: 'yyyy-MM-dd HH:mm:ss zzz' }}",
                model);

            Assert.Equal("2024-01-15 13:30:00 +01:00", result);
        }

        [Theory]
        [InlineData("2024-10-27T00:30:00Z", "2024-10-27T00:30:00Z|Sun, 27 Oct 2024 00:30:00 Z")]
        [InlineData("2024-10-27T01:30:00Z", "2024-10-27T01:30:00Z|Sun, 27 Oct 2024 01:30:00 Z")]
        public void Render_WithDateFromUtcAndUtcFormats_PreservesInstant(string started, string expected)
        {
            var result = TemplateRenderer.Render(
                "{% assign local = started | date_from_utc: 'Romance Standard Time' %}" +
                "{{ local | date_to_iso8601 }}|{{ local | date_to_rfc822 }}",
                "{\"started\":\"" + started + "\"}");

            Assert.Equal(expected, result);
        }

        [Fact]
        public void Render_WithUnspecifiedDateTime_DateFiltersUseUtc()
        {
            var model = new ExpandoObject();
            ((IDictionary<string, object>)model)["started"] = new DateTime(2024, 1, 15, 12, 30, 0);

            var result = TemplateRenderer.Render(
                "{{ started | date: 'yyyy-MM-dd HH:mm:ss zzz' }}|" +
                "{{ started | date_add_hours: 1 | date_to_iso8601 }}",
                model);

            Assert.Equal("2024-01-15 12:30:00 +00:00|2024-01-15T13:30:00Z", result);
        }

        [Fact]
        public void Render_WithDateFromUtc_ChainsWithDateArithmetic()
        {
            var result = TemplateRenderer.Render(
                "{{ started | date_from_utc: 'Romance Standard Time' | date_add_minutes: 15 | date: 'yyyy-MM-dd HH:mm:ss zzz' }}",
                "{\"started\":\"2024-01-15T12:30:00Z\"}");

            Assert.Equal("2024-01-15 13:45:00 +01:00", result);
        }

        [Fact]
        public void Render_WithDateFromUtcNow_DoesNotChangeUtcNow()
        {
            var result = TemplateRenderer.Render(
                "{{ now | date_to_iso8601 }}|{{ now | date_from_utc: 'Romance Standard Time' }}" +
                "|{{ now | date_from_utc: 'Romance Standard Time' | date_to_iso8601 }}" +
                "|{{ now | date_to_iso8601 }}|{{ now | date: 'zzz' }}",
                "{}");
            var values = result.Split('|');

            Assert.False(string.IsNullOrWhiteSpace(values[1]));
            Assert.Equal(values[0], values[2]);
            Assert.Equal(values[0], values[3]);
            Assert.Equal("+00:00", values[4]);
        }

        [Theory]
        [InlineData("")]
        [InlineData(": ''")]
        [InlineData(": '   '")]
        [InlineData(": nil")]
        [InlineData(": missing")]
        public void Render_WithDateFromUtcMissingTimeZone_ThrowsFormatException(string arguments)
        {
            Assert.Throws<FormatException>(() => TemplateRenderer.Render(
                "{{ started | date_from_utc" + arguments + " }}",
                "{\"started\":\"2024-01-15T12:30:00Z\"}"));
        }

        [Theory]
        [InlineData("Not An Installed Time Zone")]
        [InlineData("+01:00")]
        public void Render_WithDateFromUtcUnknownTimeZone_ThrowsTimeZoneNotFoundException(string timeZoneId)
        {
            Assert.Throws<TimeZoneNotFoundException>(() => TemplateRenderer.Render(
                "{{ started | date_from_utc: '" + timeZoneId + "' }}",
                "{\"started\":\"2024-01-15T12:30:00Z\"}"));
        }

        [Theory]
        [InlineData("not-a-date")]
        [InlineData("")]
        [InlineData(null)]
        public void Render_WithDateFromUtcInvalidDate_ThrowsFormatException(string started)
        {
            var model = new ExpandoObject();
            ((IDictionary<string, object>)model)["started"] = started;

            Assert.Throws<FormatException>(() => TemplateRenderer.Render(
                "{{ started | date_from_utc: 'Romance Standard Time' }}",
                model));
        }

        [Fact]
        public void Render_WithParsedTemplateAndExpandoModel_RendersTemplate()
        {
            var parser = new FluidParser();
            var template = TemplateRenderer.Parse("Hello {{ name }}", parser);
            var model = new ExpandoObject();
            ((IDictionary<string, object>)model)["name"] = "Cris";

            var result = TemplateRenderer.Render(template, model);

            Assert.Equal("Hello Cris", result);
        }

        [Fact]
        public void Render_WithDataverseInputs_RendersTemplate()
        {
            var service = new Context().Service;
            var recordId = GetFirstAccountId();

            var result = TemplateRenderer.Render(
                service,
                "Account: {{ name }}",
                recordId,
                "account");

            Assert.NotNull(result);
            Assert.StartsWith("Account: ", result);
        }

        [Fact]
        public void Render_WithAdditionalContext_MergesAndOverridesRecordValues()
        {
            var service = new Context().Service;
            var recordId = GetFirstAccountId();

            var result = TemplateRenderer.Render(
                service,
                "Account: {{ name }} | Prefix: {{ prefix }}",
                recordId,
                "account",
                "{\"prefix\":\"VIP\",\"name\":\"ABC\"}");

            Assert.Contains("Prefix: VIP", result);
            Assert.Contains("Account: ABC", result);
        }

        [Fact]
        public void Render_WithAdditionalContextOnly_UsesAdditionalContext()
        {
            var service = new Context().Service;

            var result = TemplateRenderer.Render(
                service,
                "Hello {{ name }}",
                additionalContext: "{\"name\":\"FromContext\"}");

            Assert.Equal("Hello FromContext", result);
        }

        [Fact]
        public void Render_WithOnlyRecordType_ThrowsException()
        {
            var service = new Context().Service;

            Assert.Throws<Exception>(() => TemplateRenderer.Render(
                service,
                "Hello {{ name }}",
                recordType: "account"));
        }

        [Fact]
        public void Render_WithOnlyRecordId_ThrowsException()
        {
            var service = new Context().Service;

            Assert.Throws<Exception>(() => TemplateRenderer.Render(
                service,
                "Hello {{ name }}",
                recordIdStr: Guid.NewGuid().ToString()));
        }

        [Fact]
        public void Render_WithInvalidLiquid_ThrowsException()
        {
            var service = new Context().Service;

            Assert.Throws<Exception>(() => TemplateRenderer.Render(
                service,
                "Account: {{ name"));
        }

        [Fact]
        public void BuildDataverseModel_WithAdditionalContext_MergesAndOverridesValues()
        {
            var service = new Context().Service;
            var recordId = GetFirstAccountId();

            var model = TemplateRenderer.BuildModel(
                service,
                "account",
                recordId,
                "{\"name\":\"Overridden Name\",\"prefix\":\"VIP\"}",
                new[] { "name", "prefix", "new_notrealattribute" });

            var modelDictionary = (IDictionary<string, object>)model;

            Assert.Equal("Overridden Name", modelDictionary["name"]?.ToString());
            Assert.Equal("VIP", modelDictionary["prefix"]?.ToString());
            Assert.False(modelDictionary.ContainsKey("new_notrealattribute"));
        }

        [Fact]
        public void BuildDataverseModel_WithoutRecordInputs_UsesOnlyAdditionalContext()
        {
            var service = new Context().Service;

            var model = TemplateRenderer.BuildModel(
                service,
                additionalContext: "{\"prefix\":\"VIP\",\"region\":\"NA\"}");

            var modelDictionary = (IDictionary<string, object>)model;

            Assert.Equal(2, modelDictionary.Count);
            Assert.Equal("VIP", modelDictionary["prefix"]?.ToString());
            Assert.Equal("NA", modelDictionary["region"]?.ToString());
        }

        [Fact]
        public void BuildDataverseModel_WithoutRecordInputsAndAdditionalContext_ReturnsEmptyObject()
        {
            var service = new Context().Service;

            var model = TemplateRenderer.BuildModel(service);

            var modelDictionary = (IDictionary<string, object>)model;

            Assert.Empty(modelDictionary);
        }

        [Fact]
        public void BuildDataverseModel_WithRecordTypeOnly_ThrowsException()
        {
            var service = new Context().Service;

            Assert.Throws<Exception>(() => TemplateRenderer.BuildModel(service, recordType: "account"));
        }

        [Fact]
        public void BuildDataverseModel_WithRecordIdOnly_ThrowsException()
        {
            var service = new Context().Service;
            var recordId = GetFirstAccountId();

            Assert.Throws<Exception>(() => TemplateRenderer.BuildModel(service, recordIdStr: recordId));
        }

        [Fact]
        public void RegisterCustomTags_WithEnvVar_RendersEnvironmentVariableValue()
        {
            var service = new Context().Service;
            var envVarSchemaName = GetFirstEnvironmentVariableValue();
            var expectedValue = service.GetEnvironmentVariableValue(envVarSchemaName);

            var parser = new FluidParser();
            TemplateRenderer.RegisterCustomTags(parser, service);
            var template = TemplateRenderer.Parse($"{{% _envVar {envVarSchemaName} %}}", parser);

            var model = new ExpandoObject();
            var result = TemplateRenderer.Render(template, model);

            Assert.Equal(expectedValue, result);
        }

        [Fact]
        public void RegisterCustomTags_WithOrgDetails_RendersOrganizationDetail()
        {
            var service = new Context().Service;
            var expectedValue = service.GetOrganizationDetails("FriendlyName");

            var parser = new FluidParser();
            TemplateRenderer.RegisterCustomTags(parser, service);
            var template = TemplateRenderer.Parse("{% _orgDetails FriendlyName %}", parser);

            var model = new ExpandoObject();
            var result = TemplateRenderer.Render(template, model);

            Assert.Equal(expectedValue, result);
        }

        [Fact]
        public void RegisterCustomTags_WithOrgUrl_RendersOrganizationUrls()
        {
            var service = new Context().Service;
            var expectedUrl = service.GetOrganizationUrl(null);

            var parser = new FluidParser();
            TemplateRenderer.RegisterCustomTags(parser, service);

            var template = TemplateRenderer.Parse("{% _orgUrl %}", parser);

            var model = new ExpandoObject();
            var result = TemplateRenderer.Render(template, model);

            Assert.Equal(expectedUrl, result);
        }

        [Fact]
        public void RegisterCustomTags_WithAppUrlIdentifier_UsesCanvasAppUrlWhenPresent()
        {
            var service = new Context().Service;
            var appName = GetCanvasAppNameForIdentifierTag();
            var expectedUrl = service.GetCanvasAppAttribute<string>(appName, "appopenuri") ?? string.Empty;

            var parser = new FluidParser();
            TemplateRenderer.RegisterCustomTags(parser, service);
            var template = TemplateRenderer.Parse($"{{% _appUrl {appName} %}}", parser);

            var model = new ExpandoObject();
            var result = TemplateRenderer.Render(template, model);

            Assert.Equal(expectedUrl, result);
        }

        [Fact]
        public void RegisterCustomTags_WithAppUrlIdentifier_FallsBackToModelDrivenAppOpenUri()
        {
            var service = new Context().Service;
            var appUniqueName = GetModelDrivenUniqueNameForIdentifierTag();
            var environmentUrl = service.GetOrganizationUrl(null)?.TrimEnd('/');
            var appId = service.GetMDAAttribute<Guid>(appUniqueName, "appmoduleid");
            var expectedUrl = $"{environmentUrl}/main.aspx?appid={appId.ToString()}";

            var parser = new FluidParser();
            TemplateRenderer.RegisterCustomTags(parser, service);
            var template = TemplateRenderer.Parse($"{{% _appUrl {appUniqueName} %}}", parser);

            var model = new ExpandoObject();
            var result = TemplateRenderer.Render(template, model);

            Assert.Equal(expectedUrl, result);
        }

        [Fact]
        public void RegisterCustomTags_WithAppNameIdentifier_UsesCanvasNameWhenPresent()
        {
            var service = new Context().Service;
            var appNameIdentifier = GetCanvasAppNameForIdentifierTag();
            var expectedName = service.GetCanvasAppAttribute<string>(appNameIdentifier, "name") ?? string.Empty;

            var parser = new FluidParser();
            TemplateRenderer.RegisterCustomTags(parser, service);
            var template = TemplateRenderer.Parse($"{{% _appName {appNameIdentifier} %}}", parser);

            var model = new ExpandoObject();
            var result = TemplateRenderer.Render(template, model);

            Assert.Equal(expectedName, result);
        }

        [Fact]
        public void RegisterCustomTags_WithAppNameIdentifier_FallsBackToModelDrivenDisplayName()
        {
            var service = new Context().Service;
            var appUniqueName = GetModelDrivenUniqueNameForIdentifierTag();
            var expectedName = service.GetMDAAttribute<string>(appUniqueName, "displayname") ?? string.Empty;

            var parser = new FluidParser();
            TemplateRenderer.RegisterCustomTags(parser, service);
            var template = TemplateRenderer.Parse($"{{% _appName {appUniqueName} %}}", parser);

            var model = new ExpandoObject();
            var result = TemplateRenderer.Render(template, model);

            Assert.Equal(expectedName, result);
        }

        [Fact]
        public void RegisterCustomTags_WithWebResourceIdentifier_ReturnsRawContentWithoutDecoding()
        {
            var service = new Context().Service;
            var webResourceName = $"csp_/testwebresource_{Guid.NewGuid():N}.html";
            var decodedContent = "Hello from _webResource tag";
            var encodedContent = Convert.ToBase64String(Encoding.UTF8.GetBytes(decodedContent));
            var createdWebResourceId = Guid.Empty;

            try
            {
                var webResource = new Entity("webresource")
                {
                    ["name"] = webResourceName,
                    ["displayname"] = webResourceName,
                    ["webresourcetype"] = new OptionSetValue(1),
                    ["content"] = encodedContent
                };
                createdWebResourceId = service.Create(webResource);

                var parser = new FluidParser();
                TemplateRenderer.RegisterCustomTags(parser, service);
                var template = TemplateRenderer.Parse($"{{% _webResource '{webResourceName}' %}}", parser);

                var model = new ExpandoObject();
                var result = TemplateRenderer.Render(template, model);

                Assert.Equal(encodedContent, result);
                Assert.NotEqual(decodedContent, result);
            }
            finally
            {
                if (createdWebResourceId != Guid.Empty)
                {
                    service.Delete("webresource", createdWebResourceId);
                }
            }
        }

        [Fact]
        public void RegisterCustomTags_WithMissingWebResourceIdentifier_ThrowsException()
        {
            var service = new Context().Service;
            var parser = new FluidParser();
            TemplateRenderer.RegisterCustomTags(parser, service);
            var template = TemplateRenderer.Parse("{% _webResource \"csp_/missing_webresource_name_12345.ext\" %}", parser);

            var model = new ExpandoObject();

            Assert.ThrowsAny<Exception>(() => TemplateRenderer.Render(template, model));
        }

        [Fact]
        public void RegisterCustomBlocks_NullParser_ThrowsArgumentNullException()
        {
            var service = new Context().Service;

            Assert.Throws<ArgumentNullException>(() => TemplateRenderer.RegisterCustomBlocks(null, service));
        }

        [Fact]
        public void RegisterCustomBlocks_NullService_ThrowsArgumentNullException()
        {
            var parser = new FluidParser();

            Assert.Throws<ArgumentNullException>(() => TemplateRenderer.RegisterCustomBlocks(parser, null));
        }

        [Fact]
        public void RegisterCustomBlocks_WithFetchXml_SetsResultVariableEntitiesAndCount()
        {
            var service = new Context().Service;
            var accountName = $"TemplateRendererTests_{Guid.NewGuid():N}";
            var accountId = service.Create(new Entity("account") { ["name"] = accountName });

            try
            {
                var templateSource =
@"{%- fetchxml resultVariable -%}
<fetch top='50'>
  <entity name='account'>
    <attribute name='name' />
    <filter>
      <condition attribute='accountid' operator='eq' value='{{ accountId }}' />
    </filter>
  </entity>
</fetch>
{%- endfetchxml -%}
{{ resultVariable.results.entities.size }}|{{ resultVariable.results.entities.first.name }}";

                var parser = new FluidParser();
                TemplateRenderer.RegisterCustomBlocks(parser, service);
                var template = TemplateRenderer.Parse(templateSource, parser);

                dynamic model = new ExpandoObject();
                model.accountId = accountId.ToString();

                var result = TemplateRenderer.Render(template, (ExpandoObject)model);

                Assert.Equal($"1|{accountName}", result.Trim());
            }
            finally
            {
                service.Delete("account", accountId);
            }
        }

        [Fact]
        public void RegisterCustomBlocks_WithFetchXml_SupportsIteratingEntitiesInFor()
        {
            var service = new Context().Service;
            var accountNamePrefix = $"TemplateRendererTests_{Guid.NewGuid():N}";
            var firstAccountId = service.Create(new Entity("account") { ["name"] = $"{accountNamePrefix}_1" });
            var secondAccountId = service.Create(new Entity("account") { ["name"] = $"{accountNamePrefix}_2" });

            try
            {
                var templateSource =
$@"{{%- fetchxml resultVariable -%}}
<fetch top='50'>
  <entity name='account'>
    <attribute name='name' />
    <filter>
      <condition attribute='name' operator='like' value='{accountNamePrefix}%' />
    </filter>
    <order attribute='name' />
  </entity>
</fetch>
{{%- endfetchxml -%}}
{{%- for entity in resultVariable.results.entities -%}}{{{{ entity.name }}}};{{%- endfor -%}}";

                var parser = new FluidParser();
                TemplateRenderer.RegisterCustomBlocks(parser, service);
                var template = TemplateRenderer.Parse(templateSource, parser);

                var result = TemplateRenderer.Render(template, new ExpandoObject());

                Assert.Equal($"{accountNamePrefix}_1;{accountNamePrefix}_2;", result.Trim());
            }
            finally
            {
                service.Delete("account", firstAccountId);
                service.Delete("account", secondAccountId);
            }
        }

        [Fact]
        public void RegisterCustomBlocks_WithFetchXml_ExposesXmlAttribute()
        {
            var service = new Context().Service;
            var templateSource =
@"{%- fetchxml resultVariable -%}
<fetch top='1'>
  <entity name='account'>
    <attribute name='accountid' />
  </entity>
</fetch>
{%- endfetchxml -%}
{{ resultVariable.xml }}";

            var parser = new FluidParser();
            TemplateRenderer.RegisterCustomBlocks(parser, service);
            var template = TemplateRenderer.Parse(templateSource, parser);

            var result = TemplateRenderer.Render(template, new ExpandoObject());

            Assert.Contains("<fetch top='1'>", result);
            Assert.Contains("<entity name='account'>", result);
        }

        [Fact]
        public void RegisterCustomBlocks_WithInvalidFetchXml_ThrowsException()
        {
            var service = new Context().Service;
            var templateSource =
@"{% fetchxml resultVariable %}
<fetch>
  <entity name='csp_non_existing_table'>
    <attribute name='name' />
  </entity>
</fetch>
{% endfetchxml %}";

            var parser = new FluidParser();
            TemplateRenderer.RegisterCustomBlocks(parser, service);
            var template = TemplateRenderer.Parse(templateSource, parser);

            Assert.ThrowsAny<Exception>(() => TemplateRenderer.Render(template, new ExpandoObject()));
        }
    }
}