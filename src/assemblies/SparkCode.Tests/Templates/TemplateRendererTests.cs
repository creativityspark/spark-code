using Fluid;
using SparkCode.Templates;
using System;
using System.Collections.Generic;
using System.Dynamic;
using System.Globalization;
using Xunit;

namespace SparkCode.Tests.Templates
{
    public class TemplateRendererTests
    {
        [Fact]
        public void ParseTemplate_WithInvalidLiquid_ThrowsException()
        {
            var parser = new FluidParser();

            Assert.Throws<Exception>(() => TemplateRenderer.Parse("Hello {{name", parser));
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
        public void RegisterCustomBlocks_NullService_ThrowsArgumentNullException()
        {
            var parser = new FluidParser();

            Assert.Throws<ArgumentNullException>(() => TemplateRenderer.RegisterCustomBlocks(parser, null));
        }

    }
}
